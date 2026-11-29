//! プロジェクトの型（保存形式 v2）。JSON の項目名はブラウザ版（src/matsuko-editor.html の P）に合わせる。
//! タイムラインの仕様は docs/timeline-spec.md。

use serde::{Deserialize, Serialize};

/// 1つの番組（プロジェクト）
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Project {
    /// 保存形式の版（2）
    pub v: u32,
    /// 見本プロジェクトなら 1
    pub sample: u8,
    pub media: Vec<Media>,
    /// トラック。画面の上から V3, V2, V1, A1, A2, A3 の順
    pub tracks: Vec<Track>,
    /// すべてのトラックのクリップ
    pub clips: Vec<Clip>,
    /// 書き出し範囲のイン点（秒）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pin: Option<f64>,
    /// 書き出し範囲のアウト点（秒）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pout: Option<f64>,
}

/// トラックの種類
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
pub enum TrackKind {
    /// 映像（番号の大きいトラックが上に重なる）
    #[default]
    #[serde(rename = "v")]
    Video,
    /// 音声
    #[serde(rename = "a")]
    Audio,
}

/// トラック
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Track {
    /// V1・A1 など
    pub id: String,
    pub kind: TrackKind,
    /// 画面上の高さ（px）
    pub h: f64,
    /// 補足の名前（「テロップ」「BGM」など）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// 映像トラックを表示しない
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub hide: bool,
    /// 編集できないようにする
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub lock: bool,
    /// 音声トラックを鳴らさない
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub mute: bool,
    /// 音声トラックのソロ（ソロのトラックがあれば、ソロだけを鳴らす）
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub solo: bool,
}

/// 素材
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Media {
    pub id: String,
    /// 表示名
    pub n: String,
    /// 種別：「映像」「音声」「テイク」「画像」「台本」
    pub k: String,
    /// 長さ（秒）。画像は 0
    pub d: f64,
    /// 記号（V-01 など）
    pub c: String,
    /// 権利の状態：ok / wn / free / own
    pub r: String,
    /// ファイル名
    pub f: String,
    /// ソースモニターのイン点・アウト点（秒）
    #[serde(rename = "inP", skip_serializing_if = "Option::is_none")]
    pub in_point: Option<f64>,
    #[serde(rename = "outP", skip_serializing_if = "Option::is_none")]
    pub out_point: Option<f64>,
    /// 無音などの不要部分
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub marks: Vec<Mark>,
    /// 読み込んだファイルなら 1（見本は 0）
    pub file: u8,
    /// 映像の素材に音声がないとき 1
    #[serde(rename = "noAudio")]
    pub no_audio: u8,
    /// デスクトップ版：素材ファイルのフルパスと、プロジェクトフォルダーからの相対パス（`/` 区切り）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rel: Option<String>,
    /// 表示用の色（ファイルのない見本の素材は、書き出しでこの色の画面になる）
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub col: Vec<String>,
}

/// クリップの種類
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ClipType {
    /// 素材（映像トラックなら絵、音声トラックなら音）
    #[default]
    Media,
    /// テロップ
    Title,
    /// 調整レイヤー（色補正）
    Adj,
}

/// トランジション：つなぎ目の後ろのクリップに持たせる（種類と、つなぎ目を中心にした長さ（秒））
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Transition {
    pub k: String,
    pub d: f64,
}

/// クリップ
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Clip {
    pub id: String,
    /// 置いているトラックの id
    pub tr: String,
    #[serde(rename = "type")]
    pub kind: ClipType,
    /// タイムライン上の開始（秒）
    pub start: f64,
    /// 素材の中の開始（秒）。テロップなどは 0 からの長さ
    #[serde(rename = "in")]
    pub src_in: f64,
    /// 素材の中の終了（秒）
    #[serde(rename = "out")]
    pub src_out: f64,
    /// 素材の id（type が media のとき）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub m: Option<String>,
    /// 同じ素材から作った映像と音声を結ぶ番号
    #[serde(skip_serializing_if = "Option::is_none")]
    pub link: Option<String>,
    /// 位置 X・Y（画面の幅・高さに対する %）、拡大率（%）、回転（°）、不透明度（%）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub x: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub y: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scale: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rot: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub op: Option<f64>,
    /// 音量（dB）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vol: Option<f64>,
    /// 音声のフェードイン・フェードアウトの長さ（秒）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fin: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fout: Option<f64>,
    /// このクリップの頭（前のクリップとのつなぎ目）のトランジション
    #[serde(skip_serializing_if = "Option::is_none")]
    pub xin: Option<Transition>,
    /// テロップ：文字、種類（name / q / sub / credit）、大きさ（小 / 中 / 大）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub st: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sz: Option<String>,
    /// キーフレーム（M6）：x・y・scale・rot・op ごとの列（時刻は素材の秒）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kf: Option<std::collections::BTreeMap<String, Vec<crate::keyframes::Kf>>>,
    /// エフェクト（M6）：ぼかし（1080p の画面での px）、モザイクの大きさ（同）、周辺を暗く（0〜100）
    #[serde(rename = "fxBlur", skip_serializing_if = "Option::is_none")]
    pub fx_blur: Option<f64>,
    #[serde(rename = "fxMosaic", skip_serializing_if = "Option::is_none")]
    pub fx_mosaic: Option<f64>,
    #[serde(rename = "fxVig", skip_serializing_if = "Option::is_none")]
    pub fx_vig: Option<f64>,
    /// 調整レイヤーの範囲（M6）：画面の幅・高さに対する %（どちらも 100 か、なければ画面全体）。中心は x・y
    #[serde(rename = "maskW", skip_serializing_if = "Option::is_none")]
    pub mask_w: Option<f64>,
    #[serde(rename = "maskH", skip_serializing_if = "Option::is_none")]
    pub mask_h: Option<f64>,
    /// シャドー（M6）：不透明度（%、0 でなし）、ずれ X・Y とぼかし（1080p の画面での px）、色（#rrggbb）
    #[serde(rename = "shOp", skip_serializing_if = "Option::is_none")]
    pub sh_op: Option<f64>,
    #[serde(rename = "shX", skip_serializing_if = "Option::is_none")]
    pub sh_x: Option<f64>,
    #[serde(rename = "shY", skip_serializing_if = "Option::is_none")]
    pub sh_y: Option<f64>,
    #[serde(rename = "shB", skip_serializing_if = "Option::is_none")]
    pub sh_b: Option<f64>,
    #[serde(rename = "shC", skip_serializing_if = "Option::is_none")]
    pub sh_c: Option<String>,
}

impl Clip {
    /// キーフレームのある値の列（なければ None）
    pub fn kf_of(&self, p: &str) -> Option<&[crate::keyframes::Kf]> {
        self.kf
            .as_ref()
            .and_then(|m| m.get(p))
            .filter(|l| !l.is_empty())
            .map(|l| l.as_slice())
    }
    /// モーションにキーフレームがあるか
    pub fn animated(&self) -> bool {
        ["x", "y", "scale", "rot", "op"]
            .iter()
            .any(|p| self.kf_of(p).is_some())
    }
    /// 素材の秒 s のときのモーションの値：x, y（%）, 拡大率（%）, 回転（°）, 不透明度（%）
    pub fn motion_at(&self, s: f64) -> [f64; 5] {
        let v = |p: &str, def: Option<f64>, d: f64| match self.kf_of(p) {
            Some(l) => crate::keyframes::interp(l, s),
            None => def.unwrap_or(d),
        };
        [
            v("x", self.x, 0.0),
            v("y", self.y, 0.0),
            v("scale", self.scale, 100.0),
            v("rot", self.rot, 0.0),
            v("op", self.op, 100.0),
        ]
    }
    /// クリップの長さ（秒）
    pub fn len(&self) -> f64 {
        (self.src_out - self.src_in).max(0.0)
    }
    /// フェードの長さ（イン, アウト）。足してクリップより長いときは、同じ割合で縮める（画面の fades と同じ）
    pub fn fades(&self) -> (f64, f64) {
        let l = self.len();
        let mut fi = self.fin.unwrap_or(0.0).max(0.0);
        let mut fo = self.fout.unwrap_or(0.0).max(0.0);
        if fi + fo > l && fi + fo > 0.0 {
            let k = l / (fi + fo);
            fi *= k;
            fo *= k;
        }
        (fi, fo)
    }
    /// タイムライン上の終了（秒）
    pub fn end(&self) -> f64 {
        self.start + self.len()
    }
    /// 時刻 t に映る・鳴るか（終わりの時刻は含まない）
    pub fn covers(&self, t: f64) -> bool {
        self.start <= t && t < self.end()
    }
}

/// 不要部分（無音など）
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Mark {
    pub a: f64,
    pub b: f64,
    pub k: String,
    /// 削除にしたら true
    pub done: bool,
}

impl Project {
    pub fn from_json(s: &str) -> serde_json::Result<Self> {
        serde_json::from_str(s)
    }
    pub fn media(&self, id: &str) -> Option<&Media> {
        self.media.iter().find(|m| m.id == id)
    }
    pub fn track(&self, id: &str) -> Option<&Track> {
        self.tracks.iter().find(|t| t.id == id)
    }
}
