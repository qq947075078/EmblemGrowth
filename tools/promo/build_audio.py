#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Synthesizes the ~2m40s (150-175s) Chinese Female Voiceover (zh-CN-XiaoxiaoNeural),
extracts sample-accurate 8-Act tutorial & subtitle timings, composes a 3-movement
Tactical-RPG Fantasy soundtrack (Prelude -> Tutorial Groove -> Heroic Finale)
with synced UI & Bilibili Triple-Like SFX, mixes with smooth vocal sidechain ducking,
and exports:
  - out/promo/master_audio.wav
  - out/promo/EmblemGrowth_Promo.srt
  - out/promo/timeline.json
  - out/promo/B站投稿文案与章节时间轴.md
Zero cloud credits consumed.
"""

import asyncio
import json
import math
import os
import subprocess
from pathlib import Path

import edge_tts
import imageio_ffmpeg
import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "out" / "promo"
SEG_DIR = OUT_DIR / "vo_segments_v2"
SR = 48000
VOICE = os.environ.get("PROMO_VOICE", "zh-CN-XiaoxiaoNeural")
VOICE_RATE = os.environ.get("PROMO_VOICE_RATE", "+13%")

# 8-Act (~2m35s - 2m48s) Promo + Step-by-Step Usage Tutorial Storyboard
ACTS = [
    {
        "id": "act1",
        "num": "01",
        "biliChapter": "痛点引入：告别《火焰纹章-万紫千红》盲凹坐牢",
        "eyebrow": "《火焰纹章-万紫千红》专属离线工具",
        "title": "纹章助手 · 成长工坊",
        "clauses": [
            {
                "id": "c1a",
                "speak": "玩《火焰纹章，万紫千红》的随机成长模式，还在为角色升级不涨关键属性反复读档吗？",
                "caption": "玩《火焰纹章-万紫千红》随机成长，还在为升级不涨属性反复读档吗？"
            },
            {
                "id": "c1b",
                "speak": "盲目凹点加上心算转职证，往往折腾一整晚还是顾此失彼。",
                "caption": "盲目凹点加上心算转职证，往往折腾一整晚还是顾此失彼。"
            },
            {
                "id": "c1c",
                "speak": "今天给大家带来《火焰纹章，万紫千红》安卓纯离线神器——《纹章助手，成长工坊》，三分钟教你养出满绿字主力！",
                "caption": "《火焰纹章-万紫千红》安卓离线神器：《纹章助手 · 成长工坊》上手指南！"
            }
        ],
        "sfx": [
            {"rel": 0.04, "kind": "crest_reveal"},
            {"rel": 0.66, "kind": "chime"}
        ]
    },
    {
        "id": "act2",
        "num": "02",
        "biliChapter": "上手第1步：选角色、兵种坐骑与自动核算成长率",
        "eyebrow": "上手教程 · 第 1 步：建立角色档案",
        "title": "选定角色与兵种坐骑 · 自动算成长率",
        "clauses": [
            {
                "id": "c2a",
                "speak": "它的用法超简单，全程不连游戏主机，也不读取任何存档。",
                "caption": "使用方法超简单：全程无需连接游戏主机，也不用读取任何存档。"
            },
            {
                "id": "c2b",
                "speak": "第一步，在「队伍」页新建档案，从六十四名角色库搜索选人，配好当前职业、坐骑与友好度。",
                "caption": "第一步：在「队伍」新建档案，搜索选人并配好当前职业、坐骑与友好度。"
            },
            {
                "id": "c2c",
                "speak": "填入起始等级和成长保底，系统就会自动算出九项合计成长率，一键保存建档。",
                "caption": "填入起始等级与成长保底，系统自动算出九项合计成长率，一键建档。"
            }
        ],
        "sfx": [
            {"rel": 0.00, "kind": "whoosh"},
            {"rel": 0.34, "kind": "tap"},
            {"rel": 0.64, "kind": "tap"},
            {"rel": 0.88, "kind": "chime"}
        ]
    },
    {
        "id": "act3",
        "num": "03",
        "biliChapter": "上手第2步：记录5-6级升级或离线导入实机截图",
        "eyebrow": "上手教程 · 第 2 步：采集 5–6 级成长",
        "title": "九宫格点按录入 · 实机截图离线批导",
        "clauses": [
            {
                "id": "c3a",
                "speak": "第二步，游戏里保持同一套职业和坐骑连升五到六级，期间不要穿插考试或触碰属性上限。",
                "caption": "第二步：游戏内保持同配置连升 5–6 级（期间不穿插考试、不触上限）。"
            },
            {
                "id": "c3b",
                "speak": "在「记录」页点按九宫格记下涨点：点一下加一、两下加二，没看清长按标为问号即可。",
                "caption": "在「记录」页点按九宫格：点一下 +1、两下 +2，没看清长按标为「?」。"
            },
            {
                "id": "c3c",
                "speak": "嫌手点麻烦？还能直接批量导入实机升级截图！本地离线解析像素，重复和缺级自动提醒，低置信度绝不乱猜。",
                "caption": "更支持批量导入实机升级截图：本地离线提取像素，重复缺级自动提醒！"
            }
        ],
        "sfx": [
            {"rel": 0.00, "kind": "whoosh"},
            {"rel": 0.35, "kind": "tap"},
            {"rel": 0.45, "kind": "tap"},
            {"rel": 0.68, "kind": "chime"}
        ]
    },
    {
        "id": "act4",
        "num": "04",
        "biliChapter": "上手第3步：6线程秒解21亿种子与读档进度衔接",
        "eyebrow": "上手教程 · 第 3 步：反解种子与选读档点",
        "title": "6 线程秒锁 21.4 亿种子 · 双读档无缝衔接",
        "clauses": [
            {
                "id": "c4a",
                "speak": "第三步，进入「反解」页开启最高六线程搜索，几秒内就能从二十一亿个起点锁定唯一成长种子！",
                "caption": "第三步：开启 6 线程高性能反解，几秒内从 21.47 亿起点锁定唯一种子！"
            },
            {
                "id": "c4b",
                "speak": "哪怕中间记错一级或漏记考试，内置诊断器也能帮你快速定位疑点。",
                "caption": "即使记错一级或漏记考试，内置诊断器也能快速排查矛盾疑点。"
            },
            {
                "id": "c4c",
                "speak": "点击采用后，不管你实机已经读档回到观测前重练，还是保留这几级接着玩，都能一键无缝衔接！",
                "caption": "点击采用后任选「已读档回观测前」或「保留升级继续培养」，无缝衔接！"
            }
        ],
        "sfx": [
            {"rel": 0.00, "kind": "whoosh"},
            {"rel": 0.30, "kind": "chime"},
            {"rel": 0.68, "kind": "tap"}
        ]
    },
    {
        "id": "act5",
        "num": "05",
        "biliChapter": "进阶玩法1：零消耗换装横评与手动插考推演台",
        "eyebrow": "进阶神技 · 零耗证配装 & 手动推演工作台",
        "title": "白嫖最佳兵种坐骑 · 行前插考实时重算",
        "clauses": [
            {
                "id": "c5a",
                "speak": "锁定种子后就能自由规划啦！前期缺转职证，可以在「配装」页勾选已有职业和坐骑，一键对比哪套零消耗涨点最高。",
                "caption": "前期缺证？在「配装」勾选已有职业与坐骑，一键对比哪套零消耗涨点最高。"
            },
            {
                "id": "c5b",
                "speak": "喜欢亲手精调？打开「手动推演」工作台，未来十到三十级的原始成长表全景展开！",
                "caption": "打开「手动推演」工作台，未来 10–30 级原始成长时间线全景展开！"
            },
            {
                "id": "c5c",
                "speak": "哪级涨点拉胯，就在行前点「插考」跳过低谷，或行内换职对照加点与总体面板数值；",
                "caption": "哪级拉胯就在行前点「插考」跳过低谷，或行内换职对照加点与总面板数值。"
            },
            {
                "id": "c5d",
                "speak": "封顶与战车、战象技能都会自动顺延重算，而且预览全程不扣证、不推种子。",
                "caption": "自动顺延重算封顶与战车/战象技能，且预览全程零扣证、不推进种子！"
            }
        ],
        "sfx": [
            {"rel": 0.00, "kind": "whoosh"},
            {"rel": 0.28, "kind": "tap"},
            {"rel": 0.56, "kind": "tap"},
            {"rel": 0.78, "kind": "chime"}
        ]
    },
    {
        "id": "act6",
        "num": "06",
        "biliChapter": "上手第4步：必达目标自动搜路线与首页单手跟进",
        "eyebrow": "上手教程 · 第 4 步：必达培养 & 单手防翻车",
        "title": "锁定必达目标自动规划 · 实战漏考智能补救",
        "clauses": [
            {
                "id": "c6a",
                "speak": "第四步，想省心达标就去「培养」页套用模板，把力量、速度勾上「必达」，自动搜出最省证的零缺口方案。",
                "caption": "第四步：在「培养」套用模板并勾选核心属性「必达」，自动搜出最省证方案。"
            },
            {
                "id": "c6b",
                "speak": "采用路线后回首页开启屏幕常亮，游戏里做完一步，就在手机底部单手点一下确认。",
                "caption": "采用后回首页开启「实战常亮」，游戏做完一步，手机底部单手点一次确认。"
            },
            {
                "id": "c6c",
                "speak": "万一玩嗨了漏记考试导致涨点不符，点「实机不符」就能智能反推漏考，随时一键撤回防翻车！",
                "caption": "漏记考试导致涨点不符？点「实机不符」智能反推漏考，随时一键安全撤回！"
            }
        ],
        "sfx": [
            {"rel": 0.00, "kind": "whoosh"},
            {"rel": 0.36, "kind": "tap"},
            {"rel": 0.72, "kind": "chime"}
        ]
    },
    {
        "id": "act7",
        "num": "07",
        "biliChapter": "全队统筹：共享证书账本与多周目试算分支",
        "eyebrow": "高阶统筹 · 全队共享账本 & 多周目分支",
        "title": "全队转职证最优分配 · 80 节点随时回溯",
        "clauses": [
            {
                "id": "c7a",
                "speak": "此外它还支持多周目管理与零扣证试算分支，开启共享账本后，全队转职证流水清晰可查。",
                "caption": "支持多周目与零扣证试算分支，开启共享账本后全队转职证流水清晰可查。"
            },
            {
                "id": "c7b",
                "speak": "证书紧缺时打开「全队资源分配」锁定主力，一键算出全队净增分最高的分证方案，配合八十个检查点随时回溯。",
                "caption": "打开「全队资源分配」锁定主力算出最优分证方案，配合 80 个检查点随时回溯！"
            }
        ],
        "sfx": [
            {"rel": 0.00, "kind": "whoosh"},
            {"rel": 0.45, "kind": "tap"},
            {"rel": 0.68, "kind": "chime"}
        ]
    },
    {
        "id": "act8",
        "num": "08",
        "biliChapter": "纯离线安全承诺 & 一键三连私信UP主获取体验",
        "eyebrow": "100% 纯离线零权限 · 免费体验获取方式",
        "title": "一键三连 + 私信 UP 主 · 领取安卓体验包",
        "clauses": [
            {
                "id": "c8a",
                "speak": "应用零联网权限、无广告无云端，支持防强杀存储、本地备份导出，横竖屏与深浅色全部适配。",
                "caption": "应用 0 联网权限、无广告无云端，支持防强杀存储、JSON 备份与深浅横竖屏。"
            },
            {
                "id": "c8b",
                "speak": "想在《火焰纹章，万紫千红》里告别盲凹坐牢、体验这款《纹章助手，成长工坊》的小伙伴，",
                "caption": "想在《火焰纹章-万紫千红》告别盲凹，体验《纹章助手 · 成长工坊》？"
            },
            {
                "id": "c8c",
                "speak": "欢迎长按一键三连支持一下，直接私信 UP 主即可免费获取体验包！祝大家把把满绿字，下期见！",
                "caption": "欢迎长按「一键三连」支持，直接私信 UP 主即可获取体验包！我们下期见！"
            }
        ],
        "sfx": [
            {"rel": 0.00, "kind": "whoosh"},
            {"rel": 0.54, "kind": "triple_like"},
            {"rel": 0.76, "kind": "crest_reveal"}
        ]
    }
]


async def synth_all_clauses(ffmpeg_exe: str):
    SEG_DIR.mkdir(parents=True, exist_ok=True)
    for act in ACTS:
        for cl in act["clauses"]:
            mp3_path = SEG_DIR / f"{cl['id']}.mp3"
            wav_path = SEG_DIR / f"{cl['id']}.wav"
            comm = edge_tts.Communicate(cl["speak"], VOICE, rate=VOICE_RATE)
            await comm.save(str(mp3_path))
            subprocess.run(
                [
                    ffmpeg_exe, "-y", "-i", str(mp3_path),
                    "-ac", "1", "-ar", str(SR), "-sample_fmt", "s16",
                    str(wav_path)
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )


def load_trimmed_mono(wav_path: Path) -> np.ndarray:
    sr, data = wavfile.read(str(wav_path))
    assert sr == SR
    x = data.astype(np.float32) / 32768.0
    if x.ndim > 1:
        x = x.mean(axis=1)
    thresh = 0.006
    idx = np.where(np.abs(x) > thresh)[0]
    if len(idx) == 0:
        return x
    pad = int(0.03 * SR)
    s0 = max(0, idx[0] - pad)
    s1 = min(len(x), idx[-1] + pad)
    seg = x[s0:s1].copy()
    fade = min(int(0.014 * SR), len(seg) // 4)
    if fade > 0:
        seg[:fade] *= np.linspace(0.0, 1.0, fade, dtype=np.float32)
        seg[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
    return seg


def midi_to_hz(m: float) -> float:
    return 440.0 * (2.0 ** ((m - 69.0) / 12.0))


def harp_note(freq: float, dur: float, pan: float = 0.0, amp: float = 0.15, bright: float = 1.0) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    env1 = np.exp(-t * 3.1)
    env2 = np.exp(-t * 6.5)
    env3 = np.exp(-t * 12.0)
    attack = np.minimum(1.0, t / 0.004)
    sig = attack * (
        1.00 * np.sin(2 * np.pi * freq * t) * env1
        + 0.40 * bright * np.sin(2 * np.pi * freq * 2.0 * t + 0.3) * env2
        + 0.17 * bright * np.sin(2 * np.pi * freq * 3.0 * t + 0.7) * env3
        + 0.06 * bright * np.sin(2 * np.pi * freq * 4.0 * t) * np.exp(-t * 17.0)
    ) * amp
    left = sig * math.sqrt(0.5 * (1.0 - pan))
    right = sig * math.sqrt(0.5 * (1.0 + pan))
    return np.stack([left, right], axis=1)


def flute_melody_note(freq: float, dur: float, pan: float = 0.12, amp: float = 0.055) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    att = min(int(0.06 * SR), n // 3)
    rel = min(int(0.10 * SR), n // 3)
    env = np.ones(n, dtype=np.float32)
    if att > 0:
        env[:att] = np.linspace(0, 1, att, dtype=np.float32)
    if rel > 0:
        env[-rel:] = np.linspace(1, 0, rel, dtype=np.float32)
    vib = 1.0 + 0.0022 * np.sin(2 * np.pi * 5.2 * t)
    ph = 2 * np.pi * freq * np.cumsum(vib) / SR
    sig = (0.82 * np.sin(ph) + 0.18 * np.sin(2 * ph)) * env * np.exp(-t * 0.7) * amp
    left = sig * math.sqrt(0.5 * (1.0 - pan))
    right = sig * math.sqrt(0.5 * (1.0 + pan))
    return np.stack([left, right], axis=1)


def pad_chord(midis, dur: float, amp: float = 0.065, cutoff: float = 1850.0) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    left = np.zeros(n, dtype=np.float32)
    right = np.zeros(n, dtype=np.float32)
    att = min(int(0.32 * SR), n // 3)
    rel = min(int(0.38 * SR), n // 3)
    env = np.ones(n, dtype=np.float32)
    if att > 0:
        env[:att] = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, att, dtype=np.float32))
    if rel > 0:
        env[-rel:] = 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, rel, dtype=np.float32))

    for idx, m in enumerate(midis):
        f = midi_to_hz(m)
        for det, p in [(-0.0034, -0.45), (0.0, 0.0), (0.0036, 0.45)]:
            fd = f * (1.0 + det)
            vibrato = 1.0 + 0.0012 * np.sin(2 * np.pi * 4.5 * t + idx)
            phase = 2 * np.pi * fd * np.cumsum(vibrato) / SR
            wave = 0.70 * np.sin(phase) + 0.23 * np.sin(2 * phase) + 0.09 * np.sin(3 * phase)
            pan = np.clip(p + (idx - 1.5) * 0.12, -0.8, 0.8)
            left += wave * math.sqrt(0.5 * (1.0 - pan))
            right += wave * math.sqrt(0.5 * (1.0 + pan))

    stereo = np.stack([left, right], axis=1) * (amp / max(1, len(midis)))
    stereo *= env[:, None]
    sos = signal.butter(3, cutoff, btype="low", fs=SR, output="sos")
    return signal.sosfilt(sos, stereo, axis=0).astype(np.float32)


def war_drum_hit(accent: bool = False, light: bool = False) -> np.ndarray:
    dur = 0.36 if accent else 0.24
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float32) / SR
    f0 = 92.0 if accent else 74.0
    f1 = 45.0 if accent else 41.0
    freq = f1 + (f0 - f1) * np.exp(-t * 23.0)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t * (9.0 if accent else 12.0))
    rng = np.random.default_rng(42 if accent else 99)
    mallet = rng.normal(0, 1, n).astype(np.float32) * np.exp(-t * 50.0) * 0.16
    sos = signal.butter(2, 440.0, btype="low", fs=SR, output="sos")
    mallet = signal.sosfilt(sos, mallet).astype(np.float32)
    scale = (0.14 if accent else 0.085) if light else (0.20 if accent else 0.125)
    mono = (body + mallet) * scale
    return np.stack([mono, mono], axis=1)


def make_sfx(kind: str) -> np.ndarray:
    if kind == "tap":
        n = int(0.085 * SR)
        t = np.arange(n, dtype=np.float32) / SR
        sig = (
            0.55 * np.sin(2 * np.pi * 1360 * t) * np.exp(-t * 68.0)
            + 0.45 * np.sin(2 * np.pi * 2120 * t) * np.exp(-t * 96.0)
        ) * 0.12
        return np.stack([sig * 0.9, sig * 1.1], axis=1)
    if kind == "chime":
        dur = 0.85
        out = np.zeros((int(dur * SR), 2), dtype=np.float32)
        for i, m in enumerate([74, 77, 81, 86]):
            st = int(i * 0.045 * SR)
            note = harp_note(midi_to_hz(m), dur - i * 0.045, pan=(i - 1.5) * 0.25, amp=0.105)
            out[st:st + len(note)] += note
        return out
    if kind == "triple_like":
        dur = 1.35
        out = np.zeros((int(dur * SR), 2), dtype=np.float32)
        for idx, (delay_s, chord) in enumerate([
            (0.00, [77, 81]),
            (0.26, [81, 84]),
            (0.52, [84, 89, 93]),
        ]):
            st = int(delay_s * SR)
            for m in chord:
                note = harp_note(midi_to_hz(m), dur - delay_s, pan=(idx - 1) * 0.32, amp=0.115, bright=1.25)
                out[st:st + len(note)] += note
        return out
    if kind == "crest_reveal":
        dur = 1.5
        out = np.zeros((int(dur * SR), 2), dtype=np.float32)
        for i, m in enumerate([62, 69, 74, 78, 81, 86]):
            st = int(i * 0.055 * SR)
            note = harp_note(midi_to_hz(m), dur - i * 0.055, pan=(i - 2.5) * 0.22, amp=0.12)
            out[st:st + len(note)] += note
        return out
    if kind == "whoosh":
        n = int(0.35 * SR)
        t = np.arange(n, dtype=np.float32) / SR
        rng = np.random.default_rng(777)
        noise = rng.normal(0, 1, n).astype(np.float32)
        sos = signal.butter(2, [280.0, 2100.0], btype="band", fs=SR, output="sos")
        filt = signal.sosfilt(sos, noise).astype(np.float32)
        env = np.sin(np.pi * (t / 0.35)) ** 2.2
        pan_curve = np.linspace(-0.55, 0.55, n, dtype=np.float32)
        left = filt * env * np.sqrt(0.5 * (1.0 - pan_curve)) * 0.07
        right = filt * env * np.sqrt(0.5 * (1.0 + pan_curve)) * 0.07
        return np.stack([left, right], axis=1)
    return np.zeros((1, 2), dtype=np.float32)


def add_stereo_reverb(audio: np.ndarray, wet: float = 0.26) -> np.ndarray:
    rev = np.zeros_like(audio)
    for delay_s, gain, swap in [
        (0.073, 0.36, True),
        (0.119, 0.27, False),
        (0.179, 0.19, True),
        (0.257, 0.13, False),
    ]:
        d = int(delay_s * SR)
        if d < len(audio):
            src = audio[:-d, ::-1] if swap else audio[:-d]
            rev[d:] += src * gain
    sos = signal.butter(2, 3500.0, btype="low", fs=SR, output="sos")
    rev = signal.sosfilt(sos, rev, axis=0).astype(np.float32)
    return audio + rev * wet


def compose_three_movement_bgm(total_dur: float, acts_tl) -> np.ndarray:
    n_total = int(math.ceil(total_dur * SR))
    bgm = np.zeros((n_total, 2), dtype=np.float32)

    bpm = 112.0
    beat = 60.0 / bpm
    bar = 4.0 * beat

    t_mvt2 = acts_tl[1]["start"]
    t_mvt3 = acts_tl[4]["start"]

    prog_mvt1 = [
        ([50, 57, 62, 65, 69], 38, [62, 65, 69, 74, 76, 74, 69, 65], None),
        ([46, 53, 58, 62, 65], 34, [58, 62, 65, 69, 74, 69, 65, 62], None),
        ([43, 50, 55, 58, 62], 43, [55, 58, 62, 67, 70, 67, 62, 58], None),
        ([45, 52, 57, 61, 64], 33, [57, 61, 64, 69, 73, 69, 64, 61], None),
    ]
    prog_mvt2 = [
        ([53, 60, 65, 69], 41, [65, 69, 72, 77, 76, 72, 69, 65], (77, 81)),
        ([48, 55, 60, 64], 36, [64, 67, 72, 76, 74, 72, 67, 64], (79, 76)),
        ([50, 57, 62, 65], 38, [62, 65, 69, 74, 76, 74, 69, 65], (74, 77)),
        ([46, 53, 58, 62], 34, [62, 65, 70, 74, 72, 70, 65, 62], (74, 72)),
        ([53, 60, 65, 69], 41, [65, 69, 72, 77, 79, 77, 72, 69], (81, 79)),
        ([48, 55, 60, 67], 36, [64, 67, 72, 76, 79, 76, 72, 67], (76, 74)),
        ([43, 50, 55, 58], 43, [58, 62, 67, 70, 74, 70, 67, 62], (70, 74)),
        ([45, 52, 57, 60], 33, [57, 60, 64, 69, 72, 69, 64, 60], (72, 69)),
    ]
    prog_mvt3 = [
        ([50, 57, 62, 65, 69], 38, [62, 65, 69, 74, 77, 81, 77, 74], (81, 86)),
        ([46, 53, 58, 62, 65], 34, [58, 62, 65, 70, 74, 77, 74, 70], (82, 81)),
        ([53, 57, 60, 65, 69], 41, [60, 65, 69, 72, 77, 81, 77, 72], (84, 81)),
        ([48, 55, 60, 64, 67], 36, [60, 64, 67, 72, 76, 79, 76, 72], (79, 76)),
        ([43, 50, 55, 58, 62], 43, [58, 62, 67, 70, 74, 79, 74, 70], (74, 77)),
        ([50, 57, 62, 65, 69], 41, [62, 65, 69, 74, 77, 74, 69, 65], (81, 77)),
        ([46, 53, 58, 62, 67], 34, [58, 62, 67, 70, 74, 77, 74, 70], (79, 74)),
        ([45, 52, 57, 61, 64], 33, [57, 61, 64, 69, 73, 76, 73, 69], (76, 73)),
    ]

    num_bars = int(math.ceil(total_dur / bar)) + 1
    m2_idx, m3_idx = 0, 0
    for b_idx in range(num_bars):
        t_bar = b_idx * bar
        if t_bar >= total_dur:
            break
        st_bar = int(t_bar * SR)

        if t_bar < t_mvt2:
            mvt = 1
            ch_pad, bass_m, arp_notes, mel = prog_mvt1[b_idx % len(prog_mvt1)]
            pad_amp, cutoff = 0.125, 1650.0
        elif t_bar < t_mvt3:
            mvt = 2
            ch_pad, bass_m, arp_notes, mel = prog_mvt2[m2_idx % len(prog_mvt2)]
            m2_idx += 1
            pad_amp, cutoff = 0.135, 1850.0
        else:
            mvt = 3
            ch_pad, bass_m, arp_notes, mel = prog_mvt3[m3_idx % len(prog_mvt3)]
            m3_idx += 1
            pad_amp, cutoff = 0.155, 2150.0

        chord_clip = pad_chord([bass_m] + ch_pad, bar * 1.04, amp=pad_amp, cutoff=cutoff)
        end_c = min(n_total, st_bar + len(chord_clip))
        bgm[st_bar:end_c] += chord_clip[: end_c - st_bar]

        eighth = beat * 0.5
        for step, note_m in enumerate(arp_notes):
            t_note = t_bar + step * eighth
            if t_note >= total_dur - 0.35:
                break
            st_n = int(t_note * SR)
            pan = -0.36 + (step % 4) * 0.24
            vel = 0.145 if step in (0, 4) else 0.105
            hn = harp_note(midi_to_hz(note_m), eighth * 2.3, pan=pan, amp=vel, bright=1.1 if mvt >= 2 else 0.9)
            end_n = min(n_total, st_n + len(hn))
            bgm[st_n:end_n] += hn[: end_n - st_n]

        if mel is not None and t_bar < total_dur - 1.5:
            for half_i, m_note in enumerate(mel):
                t_m = t_bar + half_i * 2.0 * beat
                st_m = int(t_m * SR)
                if st_m < n_total:
                    fn = flute_melody_note(midi_to_hz(m_note), 1.85 * beat, pan=0.18 if half_i == 0 else -0.18, amp=0.048 if mvt == 2 else 0.058)
                    end_m = min(n_total, st_m + len(fn))
                    bgm[st_m:end_m] += fn[: end_m - st_m]

        if mvt >= 2 and t_bar < total_dur - 1.4:
            pattern = [(0.0, True), (2.0, False), (3.5, False)] if mvt == 2 else [(0.0, True), (1.5, False), (2.0, True), (3.0, False), (3.5, False)]
            for beat_off, is_acc in pattern:
                t_hit = t_bar + beat_off * beat
                st_h = int(t_hit * SR)
                if st_h < n_total:
                    dh = war_drum_hit(accent=is_acc, light=(mvt == 2))
                    end_h = min(n_total, st_h + len(dh))
                    bgm[st_h:end_h] += dh[: end_h - st_h]

    bgm = add_stereo_reverb(bgm, wet=0.27)
    fi = int(0.35 * SR)
    fo = int(1.70 * SR)
    bgm[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
    bgm[-fo:] *= (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, fo, dtype=np.float32)))[:, None]
    return bgm


def fmt_srt_time(sec: float) -> str:
    ms_total = int(round(sec * 1000))
    h = ms_total // 3600000
    ms_total %= 3600000
    m = ms_total // 60000
    ms_total %= 60000
    s = ms_total // 1000
    ms = ms_total % 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def fmt_bili_chapter_time(sec: float) -> str:
    total_s = int(math.floor(sec + 0.2))
    m = total_s // 60
    s = total_s % 60
    return f"{m:02d}:{s:02d}"


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    total_clauses = sum(len(a["clauses"]) for a in ACTS)
    print(f"Synthesizing {total_clauses} female voiceover segments with {VOICE} (rate={VOICE_RATE})...")
    asyncio.run(synth_all_clauses(ffmpeg_exe))

    cursor = 0.60
    clause_gap = 0.14
    act_lead_in = 0.26
    act_tail_pad = 0.34

    vo_segments_loaded = {}
    timeline_acts = []
    subtitles = []

    for a_idx, act in enumerate(ACTS):
        act_start = 0.0 if a_idx == 0 else cursor
        if a_idx > 0:
            cursor += act_lead_in
        act_clauses = []
        for c_idx, cl in enumerate(act["clauses"]):
            mono = load_trimmed_mono(SEG_DIR / f"{cl['id']}.wav")
            vo_segments_loaded[cl["id"]] = mono
            dur = len(mono) / SR
            c_start = cursor
            c_end = c_start + dur
            sub_item = {
                "index": len(subtitles) + 1,
                "id": cl["id"],
                "actId": act["id"],
                "start": round(c_start, 4),
                "end": round(c_end, 4),
                "text": cl["caption"],
            }
            subtitles.append(sub_item)
            act_clauses.append(sub_item)
            cursor = c_end + (clause_gap if c_idx < len(act["clauses"]) - 1 else 0.0)

        cursor += act_tail_pad if a_idx < len(ACTS) - 1 else 1.65
        act_end = cursor
        timeline_acts.append({
            "id": act["id"],
            "num": act["num"],
            "biliChapter": act["biliChapter"],
            "start": round(act_start, 4),
            "end": round(act_end, 4),
            "duration": round(act_end - act_start, 4),
            "eyebrow": act["eyebrow"],
            "title": act["title"],
            "clauses": act_clauses,
            "sfx": act["sfx"],
        })

    total_duration = round(math.ceil(cursor * 60.0) / 60.0, 6)
    total_frames = int(round(total_duration * 60))
    timeline_acts[-1]["end"] = round(total_duration, 4)
    timeline_acts[-1]["duration"] = round(total_duration - timeline_acts[-1]["start"], 4)

    n_samples = int(round(total_duration * SR))
    vo_track = np.zeros((n_samples, 2), dtype=np.float32)
    vo_activity = np.zeros(n_samples, dtype=np.float32)

    for sub in subtitles:
        mono = vo_segments_loaded[sub["id"]]
        pk = float(np.max(np.abs(mono)))
        if pk > 1e-4:
            mono = mono * (0.80 / pk)
        st = int(round(sub["start"] * SR))
        ed = min(n_samples, st + len(mono))
        seg_len = ed - st
        vo_track[st:ed, 0] += mono[:seg_len]
        vo_track[st:ed, 1] += mono[:seg_len]
        vo_activity[max(0, st - int(0.14 * SR)): min(n_samples, ed + int(0.20 * SR))] = 1.0

    print(f"Composing 3-movement Tactical-RPG score ({total_duration:.2f}s / {total_duration/60:.2f} min, {total_frames} frames @ 60fps)...")
    bgm_track = compose_three_movement_bgm(total_duration, timeline_acts)

    win = int(0.24 * SR)
    kernel = np.ones(win, dtype=np.float32) / win
    smooth_act = np.convolve(vo_activity, kernel, mode="same")
    duck_gain = 0.84 - 0.54 * np.clip(smooth_act, 0.0, 1.0)
    bgm_ducked = bgm_track[:n_samples] * duck_gain[:, None]

    sfx_track = np.zeros((n_samples, 2), dtype=np.float32)
    for act in timeline_acts:
        for ev in act["sfx"]:
            t_ev = act["start"] + ev["rel"] * act["duration"]
            clip = make_sfx(ev["kind"])
            st = int(round(t_ev * SR))
            if 0 <= st < n_samples:
                ed = min(n_samples, st + len(clip))
                sfx_track[st:ed] += clip[: ed - st]

    master = vo_track + bgm_ducked + sfx_track
    master = np.tanh(master * 1.12) * 0.89
    pcm16 = np.clip(master * 32767.0, -32768, 32767).astype(np.int16)

    wav_out = OUT_DIR / "master_audio.wav"
    wavfile.write(str(wav_out), SR, pcm16)

    srt_lines = []
    for sub in subtitles:
        srt_lines.append(str(sub["index"]))
        srt_lines.append(f"{fmt_srt_time(sub['start'])} --> {fmt_srt_time(sub['end'])}")
        srt_lines.append(sub["text"])
        srt_lines.append("")
    srt_out = OUT_DIR / "EmblemGrowth_Promo.srt"
    srt_out.write_text("\n".join(srt_lines), encoding="utf-8")

    timeline_data = {
        "fps": 60,
        "width": 1920,
        "height": 1080,
        "sampleRate": SR,
        "voice": VOICE,
        "totalDuration": round(total_duration, 4),
        "totalFrames": total_frames,
        "acts": timeline_acts,
        "subtitles": subtitles,
    }
    tl_out = OUT_DIR / "timeline.json"
    tl_out.write_text(json.dumps(timeline_data, ensure_ascii=False, indent=2), encoding="utf-8")

    chapter_lines = "\n".join(
        f"{fmt_bili_chapter_time(a['start'])} {a['biliChapter']}" for a in timeline_acts
    )
    bili_doc = f"""# 《纹章助手 · 成长工坊》B站横屏投稿文案包（自动对齐视频秒数）

## 推荐投稿标题（3 选 1）
1. **【火焰纹章-万紫千红】告别盲凹坐牢！我做了个安卓纯离线凹点&全队养成神器，保姆级上手教程！**
2. **【火焰纹章-万紫千红】21亿种子秒级反解+手动插考推演！纯离线养成工坊 v1.2 实操指南**
3. **随机成长总长歪？《火焰纹章-万紫千红》纯离线凹点规划工具：截图批量录入+全队转职证最优分配！**

## 推荐视频简介（直接复制即可激活 B站播放器分段章节进度条）
专为《火焰纹章-万紫千红》随机成长模式打造的 Android 纯离线养成与凹点规划工具——《纹章助手 · 成长工坊》v1.2！
全程不连接主机、不读取存档、0 联网权限，支持 21.47 亿种子多线程反解、实机截图离线批量录入、手动插考换职推演表、必达属性自动搜路线与全队共享转职证最优分配！

👉 **想要体验的小伙伴：欢迎【一键三连】支持后，直接【私信 UP 主】免费领取安卓离线体验包！**

【视频章节导航】
{chapter_lines}

## 推荐投稿标签（Tags）
`火焰纹章` `火焰纹章万紫千红` `万紫千红` `战棋游戏` `凹点` `攻略工具` `单机游戏` `独立开发` `安卓工具`
"""
    bili_out = OUT_DIR / "B站投稿文案与章节时间轴.md"
    bili_out.write_text(bili_doc, encoding="utf-8")
    print(f"Saved {wav_out.name} ({total_duration:.2f}s), {srt_out.name}, {tl_out.name}, and {bili_out.name}.")


if __name__ == "__main__":
    main()
