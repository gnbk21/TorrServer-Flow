package log

import (
	"bytes"
	"io"
	"strings"
	"sync"
	"testing"
	"time"
)

type pausedOutput struct {
	start, resume chan struct{}
	once          sync.Once
	data          bytes.Buffer
}

func (p *pausedOutput) Write(b []byte) (int, error) {
	p.once.Do(func() { close(p.start); <-p.resume })
	return p.data.Write(b)
}

func pausedConsole(t *testing.T) (*consoleQueue, *pausedOutput) {
	t.Helper()
	p := &pausedOutput{start: make(chan struct{}), resume: make(chan struct{})}
	q := newConsoleQueue(p)
	t.Cleanup(func() {
		select {
		case <-p.resume:
		default:
			close(p.resume)
		}
		q.stop(time.Second)
	})
	q.WriteString("first\n")
	select {
	case <-p.start:
	case <-time.After(time.Second):
		t.Fatal("worker never started")
	}
	return q, p
}

func TestConsoleStallBoundsAndRecovery(t *testing.T) {
	q, p := pausedConsole(t)
	q.mu.Lock()
	q.writing = time.Now().Add(-3 * time.Second)
	q.mu.Unlock()
	b := []byte("second\n")
	q.Write(b)
	b[0] = 'X'
	w := redactingWriter{q}
	w.Write([]byte("password=private\nforged\n"))
	var writers sync.WaitGroup
	for range 8 {
		writers.Add(1)
		go func() {
			defer writers.Done()
			for range 1000 {
				q.WriteString("test\n")
			}
		}()
	}
	finished := make(chan struct{})
	go func() { writers.Wait(); close(finished) }()
	select {
	case <-finished:
	case <-time.After(2 * time.Second):
		t.Fatal("terminal blocked producers")
	}
	s := q.snapshot()
	if !s.Delayed || s.Pending != consoleCapacity || s.Dropped != 8003-consoleCapacity {
		t.Fatalf("wrong pressure %+v", s)
	}
	close(p.resume)
	q.stop(time.Second)
	select {
	case <-q.done:
	default:
		t.Fatal("failed to drain")
	}
	got := p.data.String()
	if !strings.Contains(got, "second\npassword=[redacted]\\nforged\n") || strings.Contains(got, "private") || strings.Count(got, "Skipped ") != 1 {
		t.Fatalf("incorrect queue output %.160q", got)
	}
	if s := q.snapshot(); s.Pending != 0 || s.Delayed || s.Errors != 0 {
		t.Fatalf("bad recovery %+v", s)
	}
}

func TestConsoleByteBudgetAndBoundedClose(t *testing.T) {
	q, p := pausedConsole(t)
	q.WriteString(strings.Repeat("a", consoleBytes))
	if s := q.snapshot(); s.Dropped != 1 || s.Pending != 1 {
		t.Fatalf("over budget %+v", s)
	}
	closed := make(chan struct{})
	go func() { q.stop(10 * time.Millisecond); close(closed) }()
	select {
	case <-closed:
	case <-time.After(time.Second):
		t.Fatal("shutdown blocked")
	}
	if _, err := q.WriteString("late"); err != io.ErrClosedPipe {
		t.Fatalf("after close: %v", err)
	}
	close(p.resume)
	q.stop(time.Second)
}

func TestConsoleShortWriteIsObservable(t *testing.T) {
	q := newConsoleQueue(incompleteLogWriter{})
	q.WriteString("error\n")
	q.stop(time.Second)
	if s := q.snapshot(); s.Errors != 1 || s.Pending != 0 {
		t.Fatalf("missing sink failure %+v", s)
	}
}
