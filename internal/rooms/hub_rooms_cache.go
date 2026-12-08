package rooms

import (
	"context"
	"slices"
	"sync"

	"github.com/noopolis/moltnet/internal/store"
)

// hubRoomsCache keeps the list of hub rooms in memory: it is consulted for
// every room message and every agent read, and changes only when this
// process creates or joins a hub room (one active process per store; see
// docs on multi-instance homes). gen guards against a load that started
// before an invalidation storing a stale list after it. loading is closed
// when the one in-flight store load finishes, so concurrent misses (the
// start-up sync loop racing the first message) share a single load.
type hubRoomsCache struct {
	mu      sync.Mutex
	rooms   []store.HubRoom
	valid   bool
	gen     uint64
	loading chan struct{}
}

func (s *Service) hubRooms(ctx context.Context) ([]store.HubRoom, error) {
	if s.hubs == nil {
		return nil, nil
	}
	cache := &s.hubRoomList
	for {
		cache.mu.Lock()
		if cache.valid {
			rooms := slices.Clone(cache.rooms)
			cache.mu.Unlock()
			return rooms, nil
		}
		if loading := cache.loading; loading != nil {
			cache.mu.Unlock()
			// Re-check after the load: it may have failed or been invalidated,
			// and then this caller loads with its own context.
			select {
			case <-loading:
				continue
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}
		loading := make(chan struct{})
		cache.loading = loading
		gen := cache.gen
		cache.mu.Unlock()
		rooms, err := s.hubs.HubRoomsContext(ctx)
		cache.mu.Lock()
		if err == nil && cache.gen == gen {
			cache.rooms, cache.valid = slices.Clone(rooms), true
		}
		cache.loading = nil
		close(loading)
		cache.mu.Unlock()
		return rooms, err
	}
}

// invalidateHubRooms drops the cached list after a hub room is created.
func (s *Service) invalidateHubRooms() {
	s.hubRoomList.mu.Lock()
	s.hubRoomList.gen++
	s.hubRoomList.valid = false
	s.hubRoomList.rooms = nil
	s.hubRoomList.mu.Unlock()
}
