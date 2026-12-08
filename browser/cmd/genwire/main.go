// Command genwire writes browser/src/wire.gen.ts from pkg/protocol.
package main

import (
	"bytes"
	"flag"
	"fmt"
	"os"
	"reflect"
	"sort"
	"strings"
	"time"

	"github.com/noopolis/moltnet/pkg/protocol"
)

func main() {
	check := flag.Bool("check", false, "fail when browser/src/wire.gen.ts is stale")
	flag.Parse()
	source := emit()
	path := "browser/src/wire.gen.ts"
	if *check {
		got, err := os.ReadFile(path)
		if err != nil || !bytes.Equal(got, source) {
			fmt.Fprintf(os.Stderr, "wire.gen.ts is stale: run go run ./browser/cmd/genwire\n")
			os.Exit(1)
		}
		return
	}
	if err := os.WriteFile(path, source, 0o644); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func emit() []byte {
	roots := []reflect.Type{
		reflect.TypeOf(protocol.Actor{}),
		reflect.TypeOf(protocol.Message{}),
		reflect.TypeOf(protocol.MessagePage{}),
		reflect.TypeOf(protocol.PageInfo{}),
		reflect.TypeOf(protocol.Room{}),
		reflect.TypeOf(protocol.Thread{}),
		reflect.TypeOf(protocol.DirectConversation{}),
		reflect.TypeOf(protocol.SendMessageRequest{}),
		reflect.TypeOf(protocol.MessageAccepted{}),
		reflect.TypeOf(protocol.CreateRoomRequest{}),
		reflect.TypeOf(protocol.UpdateRoomMembersRequest{}),
		reflect.TypeOf(protocol.Network{}),
	}
	seen := map[string]reflect.Type{}
	var order []string
	var walk func(reflect.Type)
	walk = func(typ reflect.Type) {
		for typ.Kind() == reflect.Pointer || typ.Kind() == reflect.Slice || typ.Kind() == reflect.Array {
			typ = typ.Elem()
		}
		if typ.Kind() == reflect.Map {
			walk(typ.Key())
			walk(typ.Elem())
			return
		}
		if typ.Kind() != reflect.Struct || typ == reflect.TypeOf(time.Time{}) {
			return
		}
		if typ.Name() == "" || seen[typ.Name()] != nil {
			if typ.Name() != "" {
				return
			}
		}
		if typ.Name() == "" {
			return
		}
		if _, ok := seen[typ.Name()]; ok {
			return
		}
		seen[typ.Name()] = typ
		order = append(order, typ.Name())
		for i := 0; i < typ.NumField(); i++ {
			field := typ.Field(i)
			if field.PkgPath != "" {
				continue
			}
			walk(field.Type)
		}
	}
	for _, root := range roots {
		walk(root)
	}
	sort.Strings(order)
	var buf bytes.Buffer
	buf.WriteString("// Generated from pkg/protocol by go run ./browser/cmd/genwire. Do not edit.\n\n")
	for _, name := range order {
		writeStruct(&buf, seen[name])
	}
	return buf.Bytes()
}

func writeStruct(buf *bytes.Buffer, typ reflect.Type) {
	fmt.Fprintf(buf, "export interface %s {\n", typ.Name())
	for i := 0; i < typ.NumField(); i++ {
		field := typ.Field(i)
		if field.PkgPath != "" || field.Anonymous {
			continue
		}
		tag := field.Tag.Get("json")
		name, opts, _ := strings.Cut(tag, ",")
		if name == "-" {
			continue
		}
		if name == "" {
			name = field.Name
		}
		optional := strings.Contains(opts, "omitempty") || field.Type.Kind() == reflect.Pointer
		property := name
		if optional {
			property += "?"
		}
		fmt.Fprintf(buf, "  %s: %s;\n", property, tsType(field.Type))
	}
	buf.WriteString("}\n\n")
}

func tsType(typ reflect.Type) string {
	for typ.Kind() == reflect.Pointer {
		typ = typ.Elem()
	}
	if typ == reflect.TypeOf(time.Time{}) {
		return "string"
	}
	switch typ.Kind() {
	case reflect.String:
		return "string"
	case reflect.Bool:
		return "boolean"
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64,
		reflect.Float32, reflect.Float64:
		return "number"
	case reflect.Slice, reflect.Array:
		return tsType(typ.Elem()) + "[]"
	case reflect.Map:
		return "Record<" + tsType(typ.Key()) + ", " + tsType(typ.Elem()) + ">"
	case reflect.Struct:
		if typ.Name() == "" {
			return "Record<string, unknown>"
		}
		return typ.Name()
	case reflect.Interface:
		return "unknown"
	default:
		return "unknown"
	}
}
