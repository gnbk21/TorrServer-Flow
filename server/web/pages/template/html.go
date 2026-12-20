package template

import (
	_ "embed"
)

//go:embed pages/DEPENDENCIES.json
var DEPENDENCIESjson []byte

//go:embed pages/Manrope-LICENSE.txt
var ManropeLICENSEtxt []byte

//go:embed pages/THIRD_PARTY_NOTICES.txt
var THIRDPARTYNOTICEStxt []byte

//go:embed pages/appearance.js
var Appearancejs []byte

//go:embed pages/assets/About-3TU9Mz9q.js
var AssetsAbout3TU9Mz9qjs []byte

//go:embed pages/assets/Add-C-8BZmmn.js
var AssetsAddC8BZmmnjs []byte

//go:embed pages/assets/AddTorrentModal-9fr6Y38W.js
var AssetsAddTorrentModal9fr6Y38Wjs []byte

//go:embed pages/assets/CacheMap-CpxGP5up.js
var AssetsCacheMapCpxGP5upjs []byte

//go:embed pages/assets/CaptionPanel-9RqG3CFa.js
var AssetsCaptionPanel9RqG3CFajs []byte

//go:embed pages/assets/CastButton-WwaVT10w.js
var AssetsCastButtonWwaVT10wjs []byte

//go:embed pages/assets/Certificates-CSb_5ehJ.js
var AssetsCertificatesCSb5ehJjs []byte

//go:embed pages/assets/CommandPalette-0Dk2tg3I.js
var AssetsCommandPalette0Dk2tg3Ijs []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-VZWlyWcI.js
var AssetsFlowDiagnosticsDrawerVZWlyWcIjs []byte

//go:embed pages/assets/FlowHealthPanel-Vykp5YHU.js
var AssetsFlowHealthPanelVykp5YHUjs []byte

//go:embed pages/assets/FlowHistoricalChart-CSgNRNFN.js
var AssetsFlowHistoricalChartCSgNRNFNjs []byte

//go:embed pages/assets/GstRuntimeStatus-DF5pEG7z.js
var AssetsGstRuntimeStatusDF5pEG7zjs []byte

//go:embed pages/assets/Handoffs-HkCHP_Nq.js
var AssetsHandoffsHkCHPNqjs []byte

//go:embed pages/assets/IntegrationSettings-BZWs_iQQ.js
var AssetsIntegrationSettingsBZWsiQQjs []byte

//go:embed pages/assets/LANTest-Cj9xcTgE.js
var AssetsLANTestCj9xcTgEjs []byte

//go:embed pages/assets/MaintenancePanel-D0KlolIF.js
var AssetsMaintenancePanelD0KlolIFjs []byte

//go:embed pages/assets/Modal-XNkb1NYc.js
var AssetsModalXNkb1NYcjs []byte

//go:embed pages/assets/PhonePairingModal-C5mbeENy.js
var AssetsPhonePairingModalC5mbeENyjs []byte

//go:embed pages/assets/PlaybackLinks-COu2LcMI.js
var AssetsPlaybackLinksCOu2LcMIjs []byte

//go:embed pages/assets/PosterSearch-aIumD4-L.js
var AssetsPosterSearchaIumD4Ljs []byte

//go:embed pages/assets/ProfilePlayer-B3WWYFj8.js
var AssetsProfilePlayerB3WWYFj8js []byte

//go:embed pages/assets/RecentSessions-Do9_uuUK.js
var AssetsRecentSessionsDo9uuUKjs []byte

//go:embed pages/assets/Series-CmYQQW0h.js
var AssetsSeriesCmYQQW0hjs []byte

//go:embed pages/assets/Series-xI6JOWdc.css
var AssetsSeriesxI6JOWdccss []byte

//go:embed pages/assets/SessionCard-cFgEKrWt.js
var AssetsSessionCardcFgEKrWtjs []byte

//go:embed pages/assets/Settings-C3Rai2mN.js
var AssetsSettingsC3Rai2mNjs []byte

//go:embed pages/assets/SettingsSwitch-CwnUtACj.js
var AssetsSettingsSwitchCwnUtACjjs []byte

//go:embed pages/assets/Television-Bifk63-4.js
var AssetsTelevisionBifk634js []byte

//go:embed pages/assets/TorrentFilesDialog-BtyA3a8o.js
var AssetsTorrentFilesDialogBtyA3a8ojs []byte

//go:embed pages/assets/Torrents-Dmj3MSUA.js
var AssetsTorrentsDmj3MSUAjs []byte

//go:embed pages/assets/autoCaptions-B409TX6S.js
var AssetsautoCaptionsB409TX6Sjs []byte

//go:embed pages/assets/certificates-Xs5Z8dZD.js
var AssetscertificatesXs5Z8dZDjs []byte

//go:embed pages/assets/compatibility-B-l16Dxs.js
var AssetscompatibilityBl16Dxsjs []byte

//go:embed pages/assets/diagnostics-DMC3wdBI.js
var AssetsdiagnosticsDMC3wdBIjs []byte

//go:embed pages/assets/diagnosticsModule-d2p5YjXL.js
var AssetsdiagnosticsModuled2p5YjXLjs []byte

//go:embed pages/assets/external-link-B6I3dykv.js
var AssetsexternallinkB6I3dykvjs []byte

//go:embed pages/assets/hls-_JdHj_0n.js
var AssetshlsJdHj0njs []byte

//go:embed pages/assets/index-B5XS6nKA.css
var AssetsindexB5XS6nKAcss []byte

//go:embed pages/assets/index-CmBpgKsF.js
var AssetsindexCmBpgKsFjs []byte

//go:embed pages/assets/integrations-D3wY3CDL.js
var AssetsintegrationsD3wY3CDLjs []byte

//go:embed pages/assets/mediaBase-iT-L6Mtl.js
var AssetsmediaBaseiTL6Mtljs []byte

//go:embed pages/assets/profile-BDrYQxEH.js
var AssetsprofileBDrYQxEHjs []byte

//go:embed pages/assets/qr-Cd7KlXZ9.js
var AssetsqrCd7KlXZ9js []byte

//go:embed pages/assets/resolveArtwork-Vcqu6Z8c.js
var AssetsresolveArtworkVcqu6Z8cjs []byte

//go:embed pages/assets/subtitles-C7frDEwY.js
var AssetssubtitlesC7frDEwYjs []byte

//go:embed pages/assets/tmdb-CFoBVFnG.js
var AssetstmdbCFoBVFnGjs []byte

//go:embed pages/assets/translation-9SK6pUpW.js
var Assetstranslation9SK6pUpWjs []byte

//go:embed pages/assets/translation-BX_cncVs.js
var AssetstranslationBXcncVsjs []byte

//go:embed pages/assets/translation-C2f-AKAn.js
var AssetstranslationC2fAKAnjs []byte

//go:embed pages/assets/translation-CrPclK-b.js
var AssetstranslationCrPclKbjs []byte

//go:embed pages/assets/translation-CuhchMrK.js
var AssetstranslationCuhchMrKjs []byte

//go:embed pages/assets/translation-DquwvFuG.js
var AssetstranslationDquwvFuGjs []byte

//go:embed pages/assets/useMutation-B1zzP6Bd.js
var AssetsuseMutationB1zzP6Bdjs []byte

//go:embed pages/browserconfig.xml
var Browserconfigxml []byte

//go:embed pages/dlnaicon-120.png
var Dlnaicon120png []byte

//go:embed pages/dlnaicon-48.png
var Dlnaicon48png []byte

//go:embed pages/favicon-16x16.png
var Favicon16x16png []byte

//go:embed pages/favicon-32x32.png
var Favicon32x32png []byte

//go:embed pages/favicon.ico
var Faviconico []byte

//go:embed pages/flow-192.svg
var Flow192svg []byte

//go:embed pages/icon.png
var Iconpng []byte

//go:embed pages/index.html
var Indexhtml []byte

//go:embed pages/logo.png
var Logopng []byte

//go:embed pages/manrope-cyrillic-ext.woff2
var Manropecyrillicextwoff2 []byte

//go:embed pages/manrope-cyrillic.woff2
var Manropecyrillicwoff2 []byte

//go:embed pages/manrope-latin-ext.woff2
var Manropelatinextwoff2 []byte

//go:embed pages/manrope-latin.woff2
var Manropelatinwoff2 []byte

//go:embed pages/mstile-150x150.png
var Mstile150x150png []byte

//go:embed pages/site.webmanifest
var Sitewebmanifest []byte

//go:embed pages/sw.js
var Swjs []byte
