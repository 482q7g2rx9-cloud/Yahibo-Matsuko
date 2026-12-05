//! 文字起こし（段階 5）：Whisper のトークン（時刻つきの文字の断片）を、テロップに向く長さのまとまりにする。
//! - 文の終わり（。？！.?!）・長い間（MAX_GAP 秒）で区切る
//! - 長くなったら区切る（日本語などは MAX_CJK 文字、英語などは MAX_LATIN 文字。英語などは単語の途中では区切らない）
//! - 読点（、,）は、ある程度の長さになっていれば区切る
//!
//! トークンは UTF-8 の途中で切れていることがあるので、バイト列のまま繋ぎ、正しい文字になったところでだけ区切る。

/// 時刻つきの断片（秒・秒・バイト列）
pub struct Piece {
    pub t0: f64,
    pub t1: f64,
    pub bytes: Vec<u8>,
}

/// まとめたもの（秒・秒・文字）
#[derive(Debug, Clone, PartialEq)]
pub struct Line {
    pub t0: f64,
    pub t1: f64,
    pub text: String,
}

pub const MAX_CJK: usize = 20;
pub const MAX_LATIN: usize = 42;
pub const MAX_GAP: f64 = 0.8;

fn is_cjk(c: char) -> bool {
    matches!(c as u32,
        0x3040..=0x30FF | 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF | 0xFF00..=0xFFEF | 0xAC00..=0xD7AF)
}
fn ends_sentence(s: &str) -> bool {
    matches!(
        s.trim_end().chars().last(),
        Some('。' | '？' | '！' | '?' | '!' | '.' | '．')
    )
}
fn ends_comma(s: &str) -> bool {
    matches!(s.trim_end().chars().last(), Some('、' | '，' | ','))
}
fn width(s: &str) -> usize {
    s.chars().filter(|c| !c.is_whitespace()).count()
}

/// 断片をまとめる
pub fn group(pieces: &[Piece]) -> Vec<Line> {
    let mut out = vec![];
    let mut buf: Vec<u8> = vec![];
    let mut t0 = 0.0;
    let mut t1 = 0.0;
    let push = |out: &mut Vec<Line>, buf: &mut Vec<u8>, t0: f64, t1: f64| {
        let s = String::from_utf8_lossy(buf).trim().to_string();
        buf.clear();
        if !s.is_empty() {
            out.push(Line {
                t0,
                t1: t1.max(t0 + 0.2),
                text: s,
            });
        }
    };
    for (i, p) in pieces.iter().enumerate() {
        if buf.is_empty() {
            t0 = p.t0;
        }
        buf.extend_from_slice(&p.bytes);
        t1 = p.t1.max(t1);
        let Ok(s) = std::str::from_utf8(&buf) else {
            continue;
        };
        let next = pieces.get(i + 1);
        let gap = next.map_or(true, |n| n.t0 - p.t1 > MAX_GAP);
        let cjk = s.chars().any(is_cjk);
        let max = if cjk { MAX_CJK } else { MAX_LATIN };
        let w = width(s);
        /* 英語などは、次の断片が空白で始まる（単語の切れ目）ときだけ、長さで区切る */
        let word_end = cjk || next.map_or(true, |n| n.bytes.first().map_or(true, |b| *b == b' '));
        let brk = gap
            || ends_sentence(s) && w >= 2
            || ends_comma(s) && w * 10 >= max * 6
            || w >= max && word_end
            || w >= max * 3 / 2;
        if brk {
            push(&mut out, &mut buf, t0, t1);
        }
    }
    if !buf.is_empty() {
        push(&mut out, &mut buf, t0, t1);
    }
    out
}

/// 16bit・モノラルの音を、Whisper の入力（-1〜1）にする
pub fn pcm_f32(raw: &[u8]) -> Vec<f32> {
    raw.chunks_exact(2)
        .map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    fn p(t0: f64, t1: f64, s: &str) -> Piece {
        Piece {
            t0,
            t1,
            bytes: s.as_bytes().to_vec(),
        }
    }

    #[test]
    fn splits_at_sentences_and_gaps() {
        let l = group(&[
            p(0.0, 0.5, "こんにちは"),
            p(0.5, 0.8, "。"),
            p(0.8, 1.2, "今日は"),
            p(1.2, 1.6, "いい天気"),
            p(3.0, 3.5, "です"),
        ]);
        let t: Vec<&str> = l.iter().map(|l| l.text.as_str()).collect();
        assert_eq!(t, ["こんにちは。", "今日はいい天気", "です"]);
        assert_eq!((l[1].t0, l[1].t1), (0.8, 1.6));
    }

    #[test]
    fn joins_broken_utf8() {
        let b = "あい".as_bytes();
        let l = group(&[
            Piece {
                t0: 0.0,
                t1: 0.1,
                bytes: b[..2].to_vec(),
            },
            Piece {
                t0: 0.1,
                t1: 0.2,
                bytes: b[2..].to_vec(),
            },
        ]);
        assert_eq!(l[0].text, "あい");
    }

    #[test]
    fn long_lines_and_words() {
        let words: Vec<Piece> = (0..20)
            .map(|i| p(i as f64 * 0.3, i as f64 * 0.3 + 0.3, " word"))
            .collect();
        let l = group(&words);
        assert!(l.len() >= 2);
        assert!(l
            .iter()
            .all(|l| !l.text.starts_with("ord") && l.text.chars().count() <= 63));
        let ja: Vec<Piece> = (0..30)
            .map(|i| p(i as f64 * 0.2, i as f64 * 0.2 + 0.2, "あいう"))
            .collect();
        let l = group(&ja);
        assert!(l.iter().all(|l| l.text.chars().count() <= 21), "{l:?}");
    }

    #[test]
    fn pcm() {
        assert_eq!(pcm_f32(&[0, 0x40, 0, 0xc0]), vec![0.5, -0.5]);
    }
}
