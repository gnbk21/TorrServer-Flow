package log

import (
	"fmt"
	"io"
	"sync"
	"time"
)

const (
	consoleCapacity     = 256
	consoleBytes        = 1 << 20
	consoleFlushTimeout = 500 * time.Millisecond
)

// Expose counters only. Never return buffered records.
type ConsoleStatus struct {
	Capacity int    `json:"capacity"`
	Pending  int    `json:"pending"`
	Dropped  uint64 `json:"dropped"`
	Errors   uint64 `json:"errors"`
	Delayed  bool   `json:"delayed"`
}

// Windows text selection and unread pipes can stall a Write indefinitely.
// Only one worker waits for the terminal, without holding producer locks.
// The record in flight counts against both limits.
type consoleQueue struct {
	mu      sync.Mutex
	records chan string
	done    chan struct{}
	closed  bool
	bytes   int
	writing time.Time
	status  ConsoleStatus
}

func newConsoleQueue(out io.Writer) *consoleQueue {
	q := &consoleQueue{
		records: make(chan string, consoleCapacity),
		done:    make(chan struct{}),
		status:  ConsoleStatus{Capacity: consoleCapacity},
	}
	go q.run(out)
	return q
}

func (q *consoleQueue) Write(p []byte) (int, error) {
	return q.enqueue(len(p), func() string { return string(p) })
}

// The console renderer already owns an immutable, formatted string.
func (q *consoleQueue) WriteString(s string) (int, error) {
	return q.enqueue(len(s), func() string { return s })
}

func (q *consoleQueue) enqueue(n int, record func() string) (int, error) {
	q.mu.Lock()
	defer q.mu.Unlock()
	if q.closed {
		return 0, io.ErrClosedPipe
	}
	if q.status.Pending >= consoleCapacity || n > consoleBytes-q.bytes {
		q.status.Dropped++
		return n, nil
	}
	q.bytes += n
	q.status.Pending++
	// Pending bounds the channel length. Only producers holding mu can send.
	q.records <- record()
	return n, nil
}

func (q *consoleQueue) run(out io.Writer) {
	defer close(q.done)
	var reported uint64
	for record := range q.records {
		q.mu.Lock()
		q.writing = time.Now()
		q.mu.Unlock()
		n, err := io.WriteString(out, record)
		q.mu.Lock()
		if err != nil || n != len(record) {
			q.status.Errors++
		} else if dropped := q.status.Dropped; dropped > reported {
			q.mu.Unlock()
			// Never feed a warning back through the queue itself.
			_, warnErr := fmt.Fprintf(out, "WARN  [Console] Skipped %d log records while output was busy.\n", dropped-reported)
			q.mu.Lock()
			if warnErr != nil {
				q.status.Errors++
			} else {
				reported = dropped
			}
		}
		q.writing = time.Time{}
		q.bytes -= len(record)
		q.status.Pending--
		q.mu.Unlock()
	}
}

func (q *consoleQueue) snapshot() ConsoleStatus {
	q.mu.Lock()
	defer q.mu.Unlock()
	status := q.status
	status.Delayed = !q.writing.IsZero() && time.Since(q.writing) >= 2*time.Second
	return status
}

func (q *consoleQueue) stop(timeout time.Duration) {
	q.mu.Lock()
	if !q.closed {
		q.closed = true
		close(q.records)
	}
	q.mu.Unlock()
	select {
	case <-q.done:
	case <-time.After(timeout):
		// Leave process-owned handles alone. The worker may drain later.
	}
}
