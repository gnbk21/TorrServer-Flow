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

//go:embed pages/assets/About-CEnDGKCq.js
var AssetsAboutCEnDGKCqjs []byte

//go:embed pages/assets/Add-BH6aESBP.js
var AssetsAddBH6aESBPjs []byte

//go:embed pages/assets/AddTorrentModal-BA8JMhNu.js
var AssetsAddTorrentModalBA8JMhNujs []byte

//go:embed pages/assets/CacheMap-oa1upOaD.js
var AssetsCacheMapoa1upOaDjs []byte

//go:embed pages/assets/CaptionPanel-BciGu7EW.js
var AssetsCaptionPanelBciGu7EWjs []byte

//go:embed pages/assets/CastButton-C10yn-tj.js
var AssetsCastButtonC10yntjjs []byte

//go:embed pages/assets/Certificates-CPeUJhUr.js
var AssetsCertificatesCPeUJhUrjs []byte

//go:embed pages/assets/CommandPalette-DmPJDxZv.js
var AssetsCommandPaletteDmPJDxZvjs []byte

//go:embed pages/assets/FlowDiagnosticsDrawer-CvdzUPXP.js
var AssetsFlowDiagnosticsDrawerCvdzUPXPjs []byte

//go:embed pages/assets/FlowHealthPanel-D9xPlFD2.js
var AssetsFlowHealthPanelD9xPlFD2js []byte

//go:embed pages/assets/FlowHistoricalChart-vHMzhVN5.js
var AssetsFlowHistoricalChartvHMzhVN5js []byte

//go:embed pages/assets/GstRuntimeStatus-DKNJedcn.js
var AssetsGstRuntimeStatusDKNJedcnjs []byte

//go:embed pages/assets/Handoffs-lAOboyKd.js
var AssetsHandoffslAOboyKdjs []byte

//go:embed pages/assets/IntegrationSettings-DKU06X3W.js
var AssetsIntegrationSettingsDKU06X3Wjs []byte

//go:embed pages/assets/LANTest-BYj3x0NN.js
var AssetsLANTestBYj3x0NNjs []byte

//go:embed pages/assets/MaintenancePanel-DAX-2PzT.js
var AssetsMaintenancePanelDAX2PzTjs []byte

//go:embed pages/assets/Modal-CkslafOJ.js
var AssetsModalCkslafOJjs []byte

//go:embed pages/assets/PhonePairingModal-B3hAzeZM.js
var AssetsPhonePairingModalB3hAzeZMjs []byte

//go:embed pages/assets/PlaybackLinks-C437Xyo2.js
var AssetsPlaybackLinksC437Xyo2js []byte

//go:embed pages/assets/PosterSearch-Cx8cTSO3.js
var AssetsPosterSearchCx8cTSO3js []byte

//go:embed pages/assets/ProfilePlayer-v_0kfKza.js
var AssetsProfilePlayerv0kfKzajs []byte

//go:embed pages/assets/RecentSessions-BvVDwAH_.js
var AssetsRecentSessionsBvVDwAHjs []byte

//go:embed pages/assets/Series-TfDurBhz.js
var AssetsSeriesTfDurBhzjs []byte

//go:embed pages/assets/Series-xI6JOWdc.css
var AssetsSeriesxI6JOWdccss []byte

//go:embed pages/assets/SessionCard-BU7Geust.js
var AssetsSessionCardBU7Geustjs []byte

//go:embed pages/assets/Settings-D-r5IcSo.js
var AssetsSettingsDr5IcSojs []byte

//go:embed pages/assets/Television-De4ij1X2.js
var AssetsTelevisionDe4ij1X2js []byte

//go:embed pages/assets/TorrentFilesDialog-DcmEkxU5.js
var AssetsTorrentFilesDialogDcmEkxU5js []byte

//go:embed pages/assets/Torrents-BV7GYhee.js
var AssetsTorrentsBV7GYheejs []byte

//go:embed pages/assets/certificates-DXfbC5GX.js
var AssetscertificatesDXfbC5GXjs []byte

//go:embed pages/assets/compatibility-B-l16Dxs.js
var AssetscompatibilityBl16Dxsjs []byte

//go:embed pages/assets/diagnosticsModule-BLzOv9Ef.js
var AssetsdiagnosticsModuleBLzOv9Efjs []byte

//go:embed pages/assets/episodes-BaVAfbeR.js
var AssetsepisodesBaVAfbeRjs []byte

//go:embed pages/assets/external-link-D_MdML8y.js
var AssetsexternallinkDMdML8yjs []byte

//go:embed pages/assets/hls-_JdHj_0n.js
var AssetshlsJdHj0njs []byte

//go:embed pages/assets/index-D0EXgEFM.css
var AssetsindexD0EXgEFMcss []byte

//go:embed pages/assets/index-DRCtRb8n.js
var AssetsindexDRCtRb8njs []byte

//go:embed pages/assets/integrations-uZz2oVQh.js
var AssetsintegrationsuZz2oVQhjs []byte

//go:embed pages/assets/mediaBase-n9rKXS9M.js
var AssetsmediaBasen9rKXS9Mjs []byte

//go:embed pages/assets/profile-dQ9gHsUe.js
var AssetsprofiledQ9gHsUejs []byte

//go:embed pages/assets/qr-BOdkVBdJ.js
var AssetsqrBOdkVBdJjs []byte

//go:embed pages/assets/subtitles-vmQcINmS.js
var AssetssubtitlesvmQcINmSjs []byte

//go:embed pages/assets/tmdb-CFoBVFnG.js
var AssetstmdbCFoBVFnGjs []byte

//go:embed pages/assets/torrentLink-2UV4kTQo.js
var AssetstorrentLink2UV4kTQojs []byte

//go:embed pages/assets/translation-BSKXeG2Z.js
var AssetstranslationBSKXeG2Zjs []byte

//go:embed pages/assets/translation-BqN-6SXy.js
var AssetstranslationBqN6SXyjs []byte

//go:embed pages/assets/translation-C3v7HZN_.js
var AssetstranslationC3v7HZNjs []byte

//go:embed pages/assets/translation-CXY0oJya.js
var AssetstranslationCXY0oJyajs []byte

//go:embed pages/assets/translation-DM2WmZrz.js
var AssetstranslationDM2WmZrzjs []byte

//go:embed pages/assets/translation-DiSfE0BS.js
var AssetstranslationDiSfE0BSjs []byte

//go:embed pages/assets/useMutation-BKc_e5al.js
var AssetsuseMutationBKce5aljs []byte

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
