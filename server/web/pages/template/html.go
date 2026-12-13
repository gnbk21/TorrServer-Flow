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

//go:embed pages/assets/About-zpgKimrK.js
var AssetsAboutzpgKimrKjs []byte

//go:embed pages/assets/Add-FnNtsfDB.js
var AssetsAddFnNtsfDBjs []byte

//go:embed pages/assets/AddTorrentModal-B9Qke8tl.js
var AssetsAddTorrentModalB9Qke8tljs []byte

//go:embed pages/assets/Button-dhsPC-Kp.js
var AssetsButtondhsPCKpjs []byte

//go:embed pages/assets/CacheMap-DfJmsFjG.js
var AssetsCacheMapDfJmsFjGjs []byte

//go:embed pages/assets/CaptionPanel-DpxdUti5.js
var AssetsCaptionPanelDpxdUti5js []byte

//go:embed pages/assets/CastButton-Cgri-nCT.js
var AssetsCastButtonCgrinCTjs []byte

//go:embed pages/assets/Certificates-4bonf6mI.js
var AssetsCertificates4bonf6mIjs []byte

//go:embed pages/assets/CommandPalette-S5hlZN8j.js
var AssetsCommandPaletteS5hlZN8jjs []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-Dzwqw112.js
var AssetsFlowDiagnosticsDrawerDzwqw112js []byte

//go:embed pages/assets/FlowHealthPanel-CTR6jDiV.js
var AssetsFlowHealthPanelCTR6jDiVjs []byte

//go:embed pages/assets/FlowHistoricalChart-B8JyvJi7.js
var AssetsFlowHistoricalChartB8JyvJi7js []byte

//go:embed pages/assets/GstRuntimeStatus-W9VD1bSr.js
var AssetsGstRuntimeStatusW9VD1bSrjs []byte

//go:embed pages/assets/Handoffs-DYc3yxeB.js
var AssetsHandoffsDYc3yxeBjs []byte

//go:embed pages/assets/IntegrationSettings-OdgY5S15.js
var AssetsIntegrationSettingsOdgY5S15js []byte

//go:embed pages/assets/LANTest-D6huN_Xv.js
var AssetsLANTestD6huNXvjs []byte

//go:embed pages/assets/MaintenancePanel-Bh1LLByo.js
var AssetsMaintenancePanelBh1LLByojs []byte

//go:embed pages/assets/Modal-CiwbX0Ve.js
var AssetsModalCiwbX0Vejs []byte

//go:embed pages/assets/PhonePairingModal-DCm2HRfn.js
var AssetsPhonePairingModalDCm2HRfnjs []byte

//go:embed pages/assets/PlaybackLinks-CVyFRO0e.js
var AssetsPlaybackLinksCVyFRO0ejs []byte

//go:embed pages/assets/PosterSearch-CDbz0vqC.js
var AssetsPosterSearchCDbz0vqCjs []byte

//go:embed pages/assets/ProfilePlayer-COKR4sQI.js
var AssetsProfilePlayerCOKR4sQIjs []byte

//go:embed pages/assets/RecentSessions-DAZGXI92.js
var AssetsRecentSessionsDAZGXI92js []byte

//go:embed pages/assets/Series-CCkr35qb.js
var AssetsSeriesCCkr35qbjs []byte

//go:embed pages/assets/Series-xI6JOWdc.css
var AssetsSeriesxI6JOWdccss []byte

//go:embed pages/assets/SessionCard-0GK-Hb40.js
var AssetsSessionCard0GKHb40js []byte

//go:embed pages/assets/Settings-B4flknT_.js
var AssetsSettingsB4flknTjs []byte

//go:embed pages/assets/Television-CvCPBVK1.js
var AssetsTelevisionCvCPBVK1js []byte

//go:embed pages/assets/TorrentFilesDialog-Ddjyk-9g.js
var AssetsTorrentFilesDialogDdjyk9gjs []byte

//go:embed pages/assets/Torrents-1BFknleW.js
var AssetsTorrents1BFknleWjs []byte

//go:embed pages/assets/certificates-MCXzbzfz.js
var AssetscertificatesMCXzbzfzjs []byte

//go:embed pages/assets/client-fh9E3pgc.js
var Assetsclientfh9E3pgcjs []byte

//go:embed pages/assets/compatibility-B-l16Dxs.js
var AssetscompatibilityBl16Dxsjs []byte

//go:embed pages/assets/createLucideIcon-DiXQlPBS.js
var AssetscreateLucideIconDiXQlPBSjs []byte

//go:embed pages/assets/diagnosticsModule-BxaoNfHw.js
var AssetsdiagnosticsModuleBxaoNfHwjs []byte

//go:embed pages/assets/episodes-D2FyQmAB.js
var AssetsepisodesD2FyQmABjs []byte

//go:embed pages/assets/external-link-BKDRtQLs.js
var AssetsexternallinkBKDRtQLsjs []byte

//go:embed pages/assets/flow-BIWttQ_u.js
var AssetsflowBIWttQujs []byte

//go:embed pages/assets/hls-D2SbReJ5.js
var AssetshlsD2SbReJ5js []byte

//go:embed pages/assets/index-CDv8cJ9v.js
var AssetsindexCDv8cJ9vjs []byte

//go:embed pages/assets/index-ur0lY97-.css
var Assetsindexur0lY97css []byte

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

//go:embed pages/assets/torrentLink-2UV4kTQo.js
var AssetstorrentLink2UV4kTQojs []byte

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
