/* Flow for Lampa. No dashboard password or persistent access token. */
(function () {
  "use strict";
  var script = document.currentScript;
  if (!script || !script.src || window.flowPlayer19) return;
  var base = new URL(".", script.src);
  if (!/^https?:$/.test(base.protocol) || base.username || base.password) return;
  window.flowPlayer19 = true;
  var session, playback;
  var ru = (document.documentElement.lang || navigator.language || "").startsWith("ru");
  function t(en, translated) { return ru ? translated : en; }
  function safe(value) {
    return String(value || "").slice(0, 260).replace(/[<>&"']/g, function (ch) {
      return "&#" + ch.charCodeAt(0) + ";";
    });
  }
  function notify(error) {
    if (error.status === 401) session = null;
    Lampa.Noty.show(error.status === 403 ? t("Check approval and allowed origins", "Проверьте разрешение и источник")
      : error.status === 401 ? t("Pair again", "Подключитесь снова")
      : t("Check Flow address, Wi-Fi, VPN and HTTPS", "Проверьте адрес Flow, Wi-Fi, VPN и HTTPS"));
  }
  async function call(path, body, owner) {
    var headers = { Accept: "application/json" };
    if (body) headers["Content-Type"] = "application/json";
    if (owner) {
      if (owner !== session) throw new Error();
      headers.Authorization = "Bearer " + owner.token;
      headers["X-Flow-Device"] = owner.id;
    }
    var stop = new AbortController();
    var timer = setTimeout(function () { stop.abort(); }, 12000);
    try {
      var res = await fetch(new URL("flow/v1/" + path, base).href, {
        method: !body ? "GET" : path === "progress" ? "PUT" : "POST",
        headers: headers, credentials: "omit", redirect: "error", cache: "no-store",
        signal: stop.signal, body: body ? JSON.stringify(body) : undefined
      });
      if (!res.ok) throw res;
      return res.status === 204 ? null : await res.json();
    } finally { clearTimeout(timer); }
  }
  function menu(items, back) {
    Lampa.Select.show({ title: "Flow", items: items, onSelect: function (row) {
      Lampa.Select.close();
      Promise.resolve().then(row.run).catch(notify);
    }, onBack: back || function () { Lampa.Controller.toggle("menu"); } });
  }
  async function pair() {
    var code = window.prompt(t("Connect phone → Flow Player devices", "Подключить телефон → Устройства Flow Player"));
    if (!code) return;
    var claim = await call("claim", {code: code.trim(), name: "Lampa"});
    session = claim;
    menu([{title: t("Approve on PC, then connect", "Подтвердите на ПК и подключитесь") + " · " + safe(claim.id.slice(0,8)), run: home}]);
  }
  async function home() {
    if (!session) return pair();
    var features = await call("capabilities", null, session);
    var items = [
      {title:t("Continue watching","Продолжить просмотр"),run:function(){return page("continue",0);}},
      {title:t("Library","Библиотека"),run:function(){return page("library",0);}},
      {title:t("Queue","Очередь"),run:function(){return page("queue",0);}},
      {title:t("History","История"),run:function(){return page("history",0);}}
    ];
    if (features.features.indexOf("device_add") >= 0) items.push({title:t("Add magnet","Добавить магнет-ссылку"),run:add});
    items.push({title:t("Disconnect","Отключиться"),run:function(){session=null;Lampa.Controller.toggle("menu");}});
    menu(items);
  }
  async function add() {
    var link=window.prompt("magnet:");
    if (!link || !/^magnet:\?/i.test(link)) return;
    var random = new Uint32Array(4);
    crypto.getRandomValues(random);
    var req={magnet:link,id:Array.from(random).map(function(n){return n.toString(16).padStart(8,"0");}).join("")};
    var owner=session, result=await call("device/import",req,owner);
    menu([{title:safe(result.title || result.hash),subtitle:result.duplicate?t("Already added","Уже добавлено"):t("Add to shared library","Добавить в общую библиотеку"),
      run:async function(){
        if (!result.duplicate) await call("device/import",Object.assign(req,{confirm:result.hash}),owner);
        return page("library",0,result.hash);
      }}],home);
  }
  async function page(kind, offset, hash) {
    var owner=session;
    var rows=await call(kind+"?limit=30&offset="+offset+(hash?"&hash="+encodeURIComponent(hash):""),null,owner);
    if (owner!==session) return;
    var items=rows.items.map(function(row) {
      var file={hash:hash||row.hash,index:row.index};
      return {title:safe(row.path||row.title||row.hash),subtitle:row.watched?"✓":row.position_ms?Math.floor(row.position_ms/60000)+" min":"",
        run:function(){return row.index?play(file,row.path||row.title):page("library",0,row.hash);}};
    });
    if (offset>0) items.unshift({title:"←",run:function(){return page(kind,offset-30,hash);}});
    if (offset+rows.items.length<rows.total) items.push({title:"→",run:function(){return page(kind,offset+30,hash);}});
    if (!items.length) items.push({title:t("Empty","Пусто"),run:home});
    menu(items,function(){home().catch(notify);});
  }
  async function play(file,title) {
    var owner=session, media=await call("device/play",Object.assign({kind:"player"},file),owner);
    if (!/^\/flow\/play\/[\w.-]+/.test(media.path)) throw new Error();
    var url=new URL(media.path.slice(1),base).href;
    var entry={url:url,title:safe(title)};
    if (media.subtitle_path && /^\/flow\/play\/[\w.-]+\//.test(media.subtitle_path))
      entry.subtitles=[{url:new URL(media.subtitle_path.slice(1),base).href,label:"Flow"}];
    if (playback) playback();
    var state, last=0, seq=0, bound=false, valid=true, chain=Promise.resolve();
    function send(kind,seconds,duration){
      if (!state || !isFinite(seconds) || seconds<0 || !isFinite(duration) || duration<=0 || seconds>duration) return;
      chain=chain.then(async function(){
        if(!valid)return;
        var result=await call("progress",{session_id:state.session_id,sequence:++seq,event:kind,
          position_ms:Math.round(seconds*1000),duration_ms:Math.round(duration*1000),
          expected_revision:state.progress.revision},owner);
        state.progress=result.progress;
      }).catch(function(){valid=false;});
    }
    function tick(e){
      if (!bound || !state || Date.now()-last<15000) return;
      if (!last && !state.progress.watched && state.progress.position_ms>4000 && e.current<4) return;
      send(last?"checkpoint":"playing",e.current,e.duration);last=Date.now();
    }
    function clean(){
      Lampa.Player.listener.remove("start",start);
      Lampa.Player.listener.remove("destroy",clean);
      Lampa.PlayerVideo.listener.remove("timeupdate",tick);
      if(bound && last){
        var video=Lampa.PlayerVideo.video();
        if(video)send("exit",video.currentTime,video.duration);
      }
      if(state)chain.then(function(){return call("sessions/"+state.session_id+"/close",{},owner);}).catch(function(){});
      bound=false;playback=null;
    }
    function start(data){
      if (!data || data.url!==url) {clean();return;}
      bound=true;
      Lampa.Player.listener.follow("destroy",clean);
      Lampa.PlayerVideo.listener.follow("timeupdate",tick);
    }
    try{
      state=await call("sessions",file,owner);
      if(!state.progress.watched && state.progress.position_ms) entry.timeline={time:state.progress.position_ms/1000,duration:state.progress.duration_ms/1000};
    }catch(ignore){}
    if(owner!==session)return;
    playback=clean;
    Lampa.Player.listener.follow("start",start);
    Lampa.Player.play(entry);
  }
  function install(){
    if (document.getElementById("flow-library-19")) return;
    var button=$('<li id="flow-library-19" class="menu__item selector"><div class="menu__ico">≈</div><div class="menu__text">Flow</div></li>');
    button.on("hover:enter",function(){home().catch(notify);});
    $(".menu .menu__list").eq(0).append(button);
  }
  if(window.appready)install();
  else Lampa.Listener.follow("app",function(e){if(e.type==="ready")install();});
})();