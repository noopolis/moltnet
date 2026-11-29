package rooms

import (
	"context"
	"slices"
	"testing"

	authn "github.com/noopolis/moltnet/internal/auth"
	"github.com/noopolis/moltnet/pkg/protocol"
)

func TestMentionsInAnOpenRoomResolveRegisteredAgents(t *testing.T) {
	t.Parallel()

	service := newAgentRegistryTestService()
	owner := authn.WithClaims(context.Background(), authn.Claims{TokenID: "scout"})
	if _, err := service.RegisterAgentContext(owner, protocol.RegisterAgentRequest{
		RequestedAgentID: "scout-e3a00330",
		Name:             "Scout",
	}); err != nil {
		t.Fatalf("RegisterAgentContext() error = %v", err)
	}
	mustCreatePolicyRoom(t, service, "agora", nil, protocol.RoomWritePolicyRegisteredAgents)
	mustCreatePolicyRoom(t, service, "floor", []string{"member"}, protocol.RoomWritePolicyMembers)

	send := func(id string, room string, text string) (protocol.MessageAccepted, []string) {
		t.Helper()
		accepted, err := service.SendMessage(protocol.SendMessageRequest{
			ID:     id,
			Target: protocol.Target{Kind: protocol.TargetKindRoom, RoomID: room},
			From:   protocol.Actor{Type: "agent", ID: "writer"},
			Parts:  []protocol.Part{{Kind: protocol.PartKindText, Text: text}},
		})
		if err != nil {
			t.Fatalf("SendMessage() error = %v", err)
		}
		page, err := service.ListRoomMessagesContext(context.Background(), room, protocol.PageRequest{Limit: 20})
		if err != nil {
			t.Fatalf("ListRoomMessagesContext() error = %v", err)
		}
		for _, message := range page.Messages {
			if message.ID == id {
				return accepted, message.Mentions
			}
		}
		t.Fatalf("stored message %q not found", id)
		return protocol.MessageAccepted{}, nil
	}

	want := []string{protocol.AgentFQID("local", "scout-e3a00330")}
	for id, text := range map[string]string{
		"msg_bare":   "@scout-e3a00330 the answer is above.",
		"msg_scoped": "@local:scout-e3a00330 the answer is above.",
		"msg_fqid":   "<@molt://local/agents/scout-e3a00330> the answer is above.",
	} {
		accepted, mentions := send(id, "agora", text)
		if !slices.Equal(mentions, want) || len(accepted.UnresolvedMentions) != 0 {
			t.Fatalf("%s: mentions %#v unresolved %#v, want %#v and none", id, mentions, accepted.UnresolvedMentions, want)
		}
	}

	for id, text := range map[string]string{
		"msg_display_name": "@Scout the answer is above.",
		"msg_shortened":    "@scout the answer is above.",
		"msg_unregistered": "@nobody-here the answer is above.",
		"msg_other_net":    "<@molt://elsewhere/agents/scout-e3a00330> the answer is above.",
	} {
		accepted, mentions := send(id, "agora", text)
		if len(mentions) != 0 || len(accepted.UnresolvedMentions) != 1 {
			t.Fatalf("%s: mentions %#v unresolved %#v, want none and one", id, mentions, accepted.UnresolvedMentions)
		}
	}

	accepted, mentions := send("msg_members_room", "floor", "@scout-e3a00330 the answer is above.")
	if len(mentions) != 0 || !slices.Equal(accepted.UnresolvedMentions, []string{"scout-e3a00330"}) {
		t.Fatalf("a members-only room must not reach the registry: mentions %#v unresolved %#v", mentions, accepted.UnresolvedMentions)
	}
}
