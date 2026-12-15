package log

import (
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"server/console"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

var (
	logPath    = ""
	webLogPath = ""
)

var webLog *log.Logger

var consoleWriter *console.Writer
var consoleOutput *consoleQueue
var restoreConsole func()

var consoleStopMu sync.Mutex
var consoleStop *consoleStopper
var closeMu sync.Mutex

type consoleStopper struct {
	once sync.Once
	stop func()
}

// SetConsoleStop lets the console owner join its reporter before any process
// exit path closes logs or restores the terminal, including API shutdown.
func SetConsoleStop(stop func()) {
	consoleStopMu.Lock()
	consoleStop = &consoleStopper{stop: stop}
	consoleStopMu.Unlock()
}

func StopConsoleStatus() {
	consoleStopMu.Lock()
	stop := consoleStop
	consoleStopMu.Unlock()
	if stop != nil && stop.stop != nil {
		// Concurrent exit paths must also wait for the first join to finish.
		stop.once.Do(stop.stop)
	}
}

// ConfigureConsole is called once after Init. File logs and services retain
// their UTC log format; only interactive/redirected console output is styled.
func ConfigureConsole(mode string, service bool) bool {
	closeMu.Lock()
	defer closeMu.Unlock()
	if logFile != nil || service {
		return false
	}
	if mode == "off" {
		// Legacy stderr is subject to the same blocking as styled stdout.
		consoleOutput = newConsoleQueue(os.Stderr)
		log.SetOutput(redactingWriter{consoleOutput})
		return false
	}
	color, restore := console.ConfigureColor(os.Stdout, mode)
	restoreConsole = restore
	consoleOutput = newConsoleQueue(os.Stdout)
	consoleWriter = console.New(consoleOutput, color)
	log.SetFlags(0)
	log.SetPrefix("")
	log.SetOutput(redactingWriter{consoleWriter})
	return true
}

func ConsoleSnapshot() *ConsoleStatus {
	closeMu.Lock()
	q := consoleOutput
	closeMu.Unlock()
	if q == nil {
		return nil
	}
	s := q.snapshot()
	return &s
}

func ConsolePanel(title string, sections []console.Section) {
	closeMu.Lock()
	defer closeMu.Unlock()
	if consoleWriter != nil {
		// Synchronous stderr could block on the very same terminal.
		_ = consoleWriter.Panel(title, sections)
	}
}

func Event(level, component, message string) {
	log.Printf("[%s] [%s] %s", level, component, RedactSecrets(message))
}

var (
	logFile    *os.File
	webLogFile *os.File
)

func Init(path, webpath string) {
	log.SetOutput(redactingWriter{os.Stderr})
	logPath = path
	webLogPath = webpath

	shared := false
	if path != "" && webpath != "" {
		left, _ := filepath.Abs(path)
		right, _ := filepath.Abs(webpath)
		shared = left == right || (runtime.GOOS == "windows" && strings.EqualFold(left, right))
		if a, e1 := os.Stat(path); e1 == nil {
			if b, e2 := os.Stat(webpath); e2 == nil && os.SameFile(a, b) {
				shared = true
			}
		}
	}
	if path != "" {
		path = filepath.Clean(path)
	}
	if webpath != "" {
		webpath = filepath.Clean(webpath)
	}

	if shared {
		ff, err := openLogFile(path)
		if err != nil {
			fmt.Fprintf(os.Stderr, "Error create log file: %v\n", err)
			return
		}
		logFile = ff
		webLogFile = ff
		webLog = log.New(redactingWriter{newRotatingLog(ff)}, " ", log.LstdFlags)
		applyServerLog(ff)
		return
	}

	if webpath != "" {
		ff, err := openLogFile(webpath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "Error create web log file: %v\n", err)
		} else {
			webLogFile = ff
			webLog = log.New(redactingWriter{newRotatingLog(ff)}, " ", log.LstdFlags)
		}
	}

	if path != "" {
		ff, err := openLogFile(path)
		if err != nil {
			fmt.Fprintf(os.Stderr, "Error create log file: %v\n", err)
			return
		}
		logFile = ff
		applyServerLog(ff)
	}
}

func openLogFile(path string) (*os.File, error) {
	if err := regularLog(path); err != nil {
		return nil, err
	}
	return os.OpenFile(path, os.O_RDWR|os.O_CREATE|os.O_APPEND, 0600)
}

func applyServerLog(ff *os.File) {
	if err := redirectStdFDs(ff); err != nil {
		fmt.Fprintf(os.Stderr, "Error redirect stdout/stderr: %v\n", err)
	}
	log.SetFlags(log.LstdFlags | log.LUTC | log.Lmsgprefix)
	log.SetPrefix("UTC0 ")
	var writer *rotatingLog
	for _, r := range rotations {
		if r.file == ff {
			writer = r
			break
		}
	}
	if writer == nil {
		writer = newRotatingLog(ff)
	}
	log.SetOutput(redactingWriter{writer})
}

// CloseConsole restores console output without closing file loggers. The API
// shutdown shortcut exits directly while other HTTP handlers can still finish;
// their file loggers must remain valid until the OS closes process handles.
func CloseConsole() {
	StopConsoleStatus()
	closeMu.Lock()
	defer closeMu.Unlock()
	closeConsoleOutput()
}

// Called with closeMu held. Bound the final drain before restoring the terminal.
func closeConsoleOutput() {
	if consoleOutput != nil {
		log.SetOutput(io.Discard)
		log.SetFlags(log.LstdFlags)
		consoleWriter = nil
		consoleOutput.stop(consoleFlushTimeout)
		consoleOutput = nil
	}
	if restoreConsole != nil {
		restoreConsole()
		restoreConsole = nil
	}
}

func Close() {
	StopConsoleStatus()
	closeMu.Lock()
	defer closeMu.Unlock()
	stopRotations()
	closeConsoleOutput()
	if logFile != nil {
		logFile.Close()
		if webLogFile == logFile {
			webLogFile = nil
			webLog = nil
		}
		logFile = nil
	}
	if webLogFile != nil {
		webLogFile.Close()
		webLogFile = nil
		webLog = nil
	}
}

func TLogln(v ...interface{}) {
	log.Print(safeLogEntry(RedactSecrets(RedactInternalMediaKey(fmt.Sprintln(v...)))))
}

var internalMediaKey = regexp.MustCompile(`probe_key=[A-Za-z0-9%_-]+`)

func RedactInternalMediaKey(s string) string {
	return internalMediaKey.ReplaceAllString(s, "probe_key=[redacted]")
}

func WebLogln(v ...interface{}) {
	if webLog != nil {
		webLog.Print(safeLogEntry(RedactSecrets(fmt.Sprintln(v...))))
	}
}

func WebLogger() gin.HandlerFunc {
	return func(c *gin.Context) {
		if webLog == nil {
			c.Next()
			return
		}
		// Request bodies and query strings may contain passwords, tracker
		// passkeys and playback capabilities. Never buffer or log them.
		c.Next()

		statusCode := c.Writer.Status()
		clientIP := c.ClientIP()
		method := c.Request.Method
		path := c.Request.URL.Path
		if strings.HasPrefix(path, "/flow/play/") {
			path = "/flow/play/[redacted]"
		}

		logStr := fmt.Sprintf("%3d | %12s | %-7s %#v",
			statusCode,
			clientIP,
			method,
			path,
		)
		WebLogln(logStr)
	}
}
