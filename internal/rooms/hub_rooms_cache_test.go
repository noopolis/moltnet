package rooms_test

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"

	"github.com/noopolis/moltnet/internal/store"
	"github.com/noopolis/moltnet/pkg/protocol"
)

type countingHubRoomsStore struct {
	*store.MemoryStore
	lists atomic.Int64
}

func (s *countingHubRoomsStore) HubRoomsContext(ctx context.Context) ([]store.HubRoom, error) {
	s.lists.Add(1)
	return s.MemoryStore.HubRoomsContext(ctx)
}

// Room messages do not list hub rooms from the store each time; the list is
// cached and refreshed when this network creates or joins one.
func TestHubRoomListIsCachedAcrossMessages(t *testing.T) {
	counting := &countingHubRoomsStore{MemoryStore: store.NewMemoryStore()}
	n := newHubNet(t, "solo", counting)
	n.start(t)
	if _, err := n.service.CreateRoom(protocol.CreateRoomRequest{ID: "plain", Members: []string{"lead"}}); err != nil {
		t.Fatal(err)
	}
	before := counting.lists.Load()
	for index := 0; index < 20; index++ {
		if _, err := n.service.SendMessage(protocol.SendMessageRequest{Target: protocol.Target{Kind: protocol.TargetKindRoom, RoomID: "plain"},
			From: protocol.Actor{Type: "agent", ID: "lead"}, Parts: []protocol.Part{{Kind: "text", Text: "hi"}}}); err != nil {
			t.Fatal(err)
		}
	}
	if listed := counting.lists.Load() - before; listed > 1 {
		t.Fatalf("20 messages listed hub rooms %d times", listed)
	}
	// Creating a hub room refreshes the cache.
	if _, err := n.service.CreateRoom(protocol.CreateRoomRequest{ID: "shared", Members: []string{"lead"}}); err != nil {
		t.Fatal(err)
	}
	if _, err := n.service.CreateHubRoomContext(context.Background(), "shared", ""); err != nil {
		t.Fatal(err)
	}
	views, err := n.service.HubRoomsContext(context.Background())
	if err != nil || len(views) != 1 {
		t.Fatalf("hub rooms after create = %#v, %v", views, err)
	}
}

// gatedHubRoomsStore holds every hub room listing until gate closes.
type gatedHubRoomsStore struct {
	*store.MemoryStore
	lists atomic.Int64
	gate  chan struct{}
}

func (s *gatedHubRoomsStore) HubRoomsContext(ctx context.Context) ([]store.HubRoom, error) {
	s.lists.Add(1)
	select {
	case <-s.gate:
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	return s.MemoryStore.HubRoomsContext(ctx)
}

// A miss while the list is loading waits for that load instead of reading
// the store again: the start-up sync loop and the first messages share one.
func TestHubRoomListMissesShareOneLoad(t *testing.T) {
	gated := &gatedHubRoomsStore{MemoryStore: store.NewMemoryStore(), gate: make(chan struct{})}
	n := newHubNet(t, "solo", gated)
	n.start(t)
	waitFor(t, func() bool { return gated.lists.Load() >= 1 }) // the start-up sync loop is loading
	cancelled, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := n.service.HubRoomsContext(cancelled); !errors.Is(err, context.Canceled) {
		t.Fatalf("waiting on the in-flight load = %v", err)
	}
	if lists := gated.lists.Load(); lists != 1 {
		t.Fatalf("a miss during a load read the store again: %d reads", lists)
	}
	close(gated.gate)
	views, err := n.service.HubRoomsContext(context.Background())
	if err != nil || len(views) != 0 || gated.lists.Load() != 1 {
		t.Fatalf("after the load = %#v, %v, %d reads", views, err, gated.lists.Load())
	}
}
