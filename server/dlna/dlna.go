package dlna

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"os"
	"os/user"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/anacrolix/dms/dlna/dms"
	"github.com/wlynxg/anet"

	"server/netbind"
	"server/settings"
	"server/web/pages/template"
)

var dmsServer *dms.Server

// DMS annotates multicast loggers with an ssdp attribute. Keep genuine
// network errors and unrelated EOFs while filtering malformed datagram noise.
type ssdpNoiseFilter struct {
	slog.Handler
	multicast bool
}

func (f ssdpNoiseFilter) WithAttrs(attrs []slog.Attr) slog.Handler {
	for _, a := range attrs {
		if a.Key == "ssdp" {
			f.multicast = true
		}
	}
	f.Handler = f.Handler.WithAttrs(attrs)
	return f
}

func (f ssdpNoiseFilter) WithGroup(name string) slog.Handler {
	f.Handler = f.Handler.WithGroup(name)
	return f
}

func (f ssdpNoiseFilter) Handle(ctx context.Context, r slog.Record) error {
	if f.multicast && r.Message == "error reading request" {
		noise := false
		r.Attrs(func(a slog.Attr) bool {
			if a.Key == "error" {
				err, _ := a.Value.Any().(error)
				noise = errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF)
			}
			return !noise
		})
		if noise {
			return nil
		}
	}
	return f.Handler.Handle(ctx, r)
}

func Start() {
	logger := slog.With("component", "dlna")
	dmsLogger := slog.New(ssdpNoiseFilter{Handler: logger.Handler()})
	dmsServer = &dms.Server{
		Logger: dmsLogger,
		Interfaces: func() (ifs []net.Interface) {
			var err error
			ifaces, err := anet.Interfaces()
			if err != nil {
				logger.Error("DLNA server error", "error", err)
				return
				// os.Exit(1) // avoid start on Android 13+
			}
			for _, i := range ifaces {
				// interface flags seem to always be 0 on Windows
				if runtime.GOOS != "windows" && (i.Flags&net.FlagLoopback != 0 || i.Flags&net.FlagUp == 0 || i.Flags&net.FlagMulticast == 0) {
					continue
				}
				ifs = append(ifs, i)
			}
			return
		}(),
		HTTPConn: func() net.Listener {
			port := 9080
			for {
				logger.Debug("Checking DLNA port", "port", port)
				if err := netbind.CheckPort(settings.IPs, strconv.Itoa(port)); err == nil {
					break
				}
				port++
			}
			logger.Info("DLNA listening", "port", port)
			conn, err := netbind.Listen(settings.IPs, strconv.Itoa(port))
			if err != nil {
				logger.Error("DLNA server error", "error", err)
				os.Exit(1)
			}
			return conn
		}(),
		FriendlyName:        getDefaultFriendlyName(),
		NoTranscode:         true,
		NoProbe:             true,
		StallEventSubscribe: false,
		Icons: []dms.Icon{
			{
				Width:    48,
				Height:   48,
				Depth:    24,
				Mimetype: "image/png",
				Bytes:    template.Dlnaicon48png,
			},
			{
				Width:    120,
				Height:   120,
				Depth:    24,
				Mimetype: "image/png",
				Bytes:    template.Dlnaicon120png,
			},
		},
		LogHeaders:     settings.BTsets().EnableDebug,
		NotifyInterval: 30 * time.Second,
		AllowedIpNets: func() []*net.IPNet {
			var nets []*net.IPNet
			_, ipnet, _ := net.ParseCIDR("0.0.0.0/0")
			nets = append(nets, ipnet)
			_, ipnet, _ = net.ParseCIDR("::/0")
			nets = append(nets, ipnet)
			return nets
		}(),
		OnBrowseDirectChildren: onBrowse,
		OnBrowseMetadata:       onBrowseMeta,
	}

	if err := dmsServer.Init(); err != nil {
		logger.Error("Initializing DMS server", "error", err)
		os.Exit(1)
	}
	go func() {
		if err := dmsServer.Run(); err != nil {
			logger.Error("DLNA server error", "error", err)
			os.Exit(1)
		}
	}()
}

func Stop() {
	if dmsServer != nil {
		dmsServer.Close()
		dmsServer = nil
	}
}

func onBrowse(path, rootObjectPath, host, userAgent string) (ret []interface{}, err error) {
	if path == "/" {
		ret = getRoot()
		return
	} else if path == "/TR" {
		ret = getTorrentCategories()
		return
	} else if strings.HasPrefix(path, "/TR/") {
		ret = getTorrentsByCategory(path)
		return
	} else if isHashPath(path) {
		ret = getTorrent(path, host)
		return
	} else if filepath.Base(path) == "LD" {
		ret = loadTorrent(path, host)
	}
	return
}

func onBrowseMeta(path string, rootObjectPath string, host, userAgent string) (ret interface{}, err error) {
	ret = getTorrentMeta(path, host)
	if ret == nil {
		err = fmt.Errorf("meta not found")
	}
	return
}

func getDefaultFriendlyName() string {
	logger := slog.With("component", "dlna")

	if settings.BTsets().FriendlyName != "" {
		return settings.BTsets().FriendlyName
	}

	ret := "TorrServer"
	userName := ""
	user, err := user.Current()
	if err != nil {
		logger.Warn("Cannot read username", "error", err)
	} else {
		userName = user.Name
	}
	host, err := os.Hostname()
	if err != nil {
		logger.Warn("Cannot read hostname", "error", err)
	}

	if userName == "" && host == "" {
		return ret
	}

	if userName != "" && host != "" {
		if userName == host {
			return ret + ": " + userName
		}
		return ret + ": " + userName + " on " + host
	}

	if host == "localhost" { // useless host, use 1st IP
		ifaces, err := anet.Interfaces()
		if err != nil {
			return ret + ": " + userName + "@" + host
		}
		var list []string
		for _, i := range ifaces {
			// interface flags seem to always be 0 on Windows
			if runtime.GOOS != "windows" && (i.Flags&net.FlagLoopback != 0 || i.Flags&net.FlagUp == 0 || i.Flags&net.FlagMulticast == 0) {
				continue
			}
			addrs, _ := anet.InterfaceAddrsByInterface(&i)
			for _, addr := range addrs {
				var ip net.IP
				switch v := addr.(type) {
				case *net.IPNet:
					ip = v.IP
				case *net.IPAddr:
					ip = v.IP
				}
				if !ip.IsLoopback() && ip.To4() != nil {
					list = append(list, ip.String())
				}
			}
		}
		if len(list) > 0 {
			sort.Strings(list)
			return ret + " " + list[0]
		}
	}
	return ret + ": " + userName + "@" + host
}
