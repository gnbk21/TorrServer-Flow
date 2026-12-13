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

//go:embed pages/assets/About-BIptLsau.js
var AssetsAboutBIptLsaujs []byte

//go:embed pages/assets/Add-CXC6lFfi.js
var AssetsAddCXC6lFfijs []byte

//go:embed pages/assets/AddTorrentModal-DFHRANCX.js
var AssetsAddTorrentModalDFHRANCXjs []byte

//go:embed pages/assets/Button-dhsPC-Kp.js
var AssetsButtondhsPCKpjs []byte

//go:embed pages/assets/CacheMap-DZrMpyKx.js
var AssetsCacheMapDZrMpyKxjs []byte

//go:embed pages/assets/CaptionPanel-DYsiaqIf.js
var AssetsCaptionPanelDYsiaqIfjs []byte

//go:embed pages/assets/CastButton-Cgri-nCT.js
var AssetsCastButtonCgrinCTjs []byte

//go:embed pages/assets/Certificates-zEbG72PX.js
var AssetsCertificateszEbG72PXjs []byte

//go:embed pages/assets/CommandPalette-DU1-3Fjv.js
var AssetsCommandPaletteDU13Fjvjs []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-BPnR6sNx.js
var AssetsFlowDiagnosticsDrawerBPnR6sNxjs []byte

//go:embed pages/assets/FlowHealthPanel-CLqVjWVh.js
var AssetsFlowHealthPanelCLqVjWVhjs []byte

//go:embed pages/assets/FlowHistoricalChart-B8JyvJi7.js
var AssetsFlowHistoricalChartB8JyvJi7js []byte

//go:embed pages/assets/GstRuntimeStatus-Ds-DUpjb.js
var AssetsGstRuntimeStatusDsDUpjbjs []byte

//go:embed pages/assets/Handoffs-DYc3yxeB.js
var AssetsHandoffsDYc3yxeBjs []byte

//go:embed pages/assets/IntegrationSettings-eSkbZ58A.js
var AssetsIntegrationSettingseSkbZ58Ajs []byte

//go:embed pages/assets/LANTest-bv2GD7xe.js
var AssetsLANTestbv2GD7xejs []byte

//go:embed pages/assets/MaintenancePanel-nj0V3b2J.js
var AssetsMaintenancePanelnj0V3b2Jjs []byte

//go:embed pages/assets/Modal-Dki2feAG.js
var AssetsModalDki2feAGjs []byte

//go:embed pages/assets/PhonePairingModal-DS6tlaAg.js
var AssetsPhonePairingModalDS6tlaAgjs []byte

//go:embed pages/assets/PlaybackLinks-BIs7uytp.js
var AssetsPlaybackLinksBIs7uytpjs []byte

//go:embed pages/assets/PosterSearch-CDbz0vqC.js
var AssetsPosterSearchCDbz0vqCjs []byte

//go:embed pages/assets/ProfilePlayer-BYl0swkl.js
var AssetsProfilePlayerBYl0swkljs []byte

//go:embed pages/assets/RecentSessions-CRN-3r-X.js
var AssetsRecentSessionsCRN3rXjs []byte

//go:embed pages/assets/Series-BI_6-OEp.css
var AssetsSeriesBI6OEpcss []byte

//go:embed pages/assets/Series-DrIrTZR6.js
var AssetsSeriesDrIrTZR6js []byte

//go:embed pages/assets/SessionCard-CkcxffT-.js
var AssetsSessionCardCkcxffTjs []byte

//go:embed pages/assets/Settings-B8XQ8C3K.js
var AssetsSettingsB8XQ8C3Kjs []byte

//go:embed pages/assets/Television-CfF4JdbQ.js
var AssetsTelevisionCfF4JdbQjs []byte

//go:embed pages/assets/TorrentFilesDialog-h3lme99n.js
var AssetsTorrentFilesDialogh3lme99njs []byte

//go:embed pages/assets/Torrents-CwcuJgr1.js
var AssetsTorrentsCwcuJgr1js []byte

//go:embed pages/assets/certificates-MCXzbzfz.js
var AssetscertificatesMCXzbzfzjs []byte

//go:embed pages/assets/client-fh9E3pgc.js
var Assetsclientfh9E3pgcjs []byte

//go:embed pages/assets/compatibility-B-l16Dxs.js
var AssetscompatibilityBl16Dxsjs []byte

//go:embed pages/assets/createLucideIcon-DiXQlPBS.js
var AssetscreateLucideIconDiXQlPBSjs []byte

//go:embed pages/assets/diagnosticsModule-CpJqU3BH.js
var AssetsdiagnosticsModuleCpJqU3BHjs []byte

//go:embed pages/assets/episodes-KSfKNJbG.js
var AssetsepisodesKSfKNJbGjs []byte

//go:embed pages/assets/external-link-BKDRtQLs.js
var AssetsexternallinkBKDRtQLsjs []byte

//go:embed pages/assets/flow-BIWttQ_u.js
var AssetsflowBIWttQujs []byte

//go:embed pages/assets/hls-D2SbReJ5.js
var AssetshlsD2SbReJ5js []byte

//go:embed pages/assets/index-DJofPr0p.css
var AssetsindexDJofPr0pcss []byte

//go:embed pages/assets/index-IV1XgUsZ.js
var AssetsindexIV1XgUsZjs []byte

//go:embed pages/assets/integrations-DSjyDnO8.js
var AssetsintegrationsDSjyDnO8js []byte

//go:embed pages/assets/mediaBase-MlviG-ah.js
var AssetsmediaBaseMlviGahjs []byte

//go:embed pages/assets/networkSchema-DaS68R29.js
var AssetsnetworkSchemaDaS68R29js []byte

//go:embed pages/assets/qr-CZPQamKh.js
var AssetsqrCZPQamKhjs []byte

//go:embed pages/assets/queries-D1FSVsvn.js
var AssetsqueriesD1FSVsvnjs []byte

//go:embed pages/assets/rolldown-runtime-XKyaHtl9.js
var AssetsrolldownruntimeXKyaHtl9js []byte

//go:embed pages/assets/schemas-BZTWA_IM.js
var AssetsschemasBZTWAIMjs []byte

//go:embed pages/assets/schemas-Ct8qkdL4.js
var AssetsschemasCt8qkdL4js []byte

//go:embed pages/assets/subtitles-CYb5HoME.js
var AssetssubtitlesCYb5HoMEjs []byte

//go:embed pages/assets/tmdb-CFoBVFnG.js
var AssetstmdbCFoBVFnGjs []byte

//go:embed pages/assets/translation-5vkQwkVW.js
var Assetstranslation5vkQwkVWjs []byte

//go:embed pages/assets/translation-Cm_j-_IR.js
var AssetstranslationCmjIRjs []byte

//go:embed pages/assets/translation-DCDks_3a.js
var AssetstranslationDCDks3ajs []byte

//go:embed pages/assets/translation-DNW4SfZs.js
var AssetstranslationDNW4SfZsjs []byte

//go:embed pages/assets/translation-EEVuEznw.js
var AssetstranslationEEVuEznwjs []byte

//go:embed pages/assets/translation-MLj5KTAU.js
var AssetstranslationMLj5KTAUjs []byte

//go:embed pages/assets/useMutation-DiXZZ7ca.js
var AssetsuseMutationDiXZZ7cajs []byte

//go:embed pages/assets/useQuery-BV388AOS.js
var AssetsuseQueryBV388AOSjs []byte

//go:embed pages/assets/useTranslation-CAyvEUDb.js
var AssetsuseTranslationCAyvEUDbjs []byte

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
