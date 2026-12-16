# 模型来源与许可

模型作为独立 Release 附件提供，不提交到 Git，也不适用本项目源码的 MIT 许可。
权重保持原下载版本，不作微调。CTranslate2 格式转换及量化信息以各模型卡为准。

| 本地目录 | 用途 | 下载来源 / 转换者 | 上游与许可 |
| --- | --- | --- | --- |
| `faster-whisper-tiny` | 快速语音识别 | [Systran/faster-whisper-tiny](https://huggingface.co/Systran/faster-whisper-tiny) | [OpenAI Whisper](https://github.com/openai/whisper)，MIT |
| `faster-whisper-base` | 轻量语音识别 | [Systran/faster-whisper-base](https://huggingface.co/Systran/faster-whisper-base) | [OpenAI Whisper](https://github.com/openai/whisper)，MIT |
| `faster-whisper-small` | 较准确的语音识别 | [Systran/faster-whisper-small](https://huggingface.co/Systran/faster-whisper-small) | [OpenAI Whisper](https://github.com/openai/whisper)，MIT |
| `faster-whisper-medium` | 更高精度语音识别 | [Systran/faster-whisper-medium](https://huggingface.co/Systran/faster-whisper-medium) | [OpenAI Whisper](https://github.com/openai/whisper)，MIT |
| `faster-whisper-large-v3` | 大模型与粤语识别 | [Systran/faster-whisper-large-v3](https://huggingface.co/Systran/faster-whisper-large-v3) | [OpenAI Whisper](https://github.com/openai/whisper)，MIT |
| `faster-whisper-large-v3-turbo` | 粤语及更高精度识别 | [deepdml/faster-whisper-large-v3-turbo-ct2](https://huggingface.co/deepdml/faster-whisper-large-v3-turbo-ct2) | [OpenAI whisper-large-v3-turbo](https://huggingface.co/openai/whisper-large-v3-turbo)，MIT |
| `opus-mt-en-zh` | 英译中 | [Sams200/opus-mt-en-zh](https://huggingface.co/Sams200/opus-mt-en-zh) | [Helsinki-NLP/opus-mt-en-zh](https://huggingface.co/Helsinki-NLP/opus-mt-en-zh)，Apache-2.0 |
| `opus-mt-zh-en` | 中译英 | [Sams200/opus-mt-zh-en](https://huggingface.co/Sams200/opus-mt-zh-en) | [Helsinki-NLP/opus-mt-zh-en](https://huggingface.co/Helsinki-NLP/opus-mt-zh-en)，CC-BY-4.0 |
| `opus-mt-ja-en` | 日译英 | [Sams200/opus-mt-ja-en](https://huggingface.co/Sams200/opus-mt-ja-en) | [Helsinki-NLP/opus-mt-ja-en](https://huggingface.co/Helsinki-NLP/opus-mt-ja-en)，CC-BY-4.0 |
| `opus-mt-en-ja` | 英译日 | [playto-mt/opus-tatoeba-en-ja-ct2](https://huggingface.co/playto-mt/opus-tatoeba-en-ja-ct2) | [Helsinki-NLP/opus-tatoeba-en-ja](https://huggingface.co/Helsinki-NLP/opus-tatoeba-en-ja)，CC-BY-4.0 |

Whisper 模型由 OpenAI 提供，faster-whisper 模型由对应模型仓库转换为 CTranslate2 格式。
OPUS-MT 模型由赫尔辛基大学 Language Technology Research Group / Helsinki-NLP 训练；
中英日翻译权重的格式转换者分别为 Sams200 与 playto-mt。
本项目仅整合这些既有模型，不主张模型训练或权重的原创权利。

CC-BY-4.0 说明与完整条款：<https://creativecommons.org/licenses/by/4.0/>。
本项目保留模型卡、作者、来源及许可信息。重新分发模型时请保留这些署名和条款。
模型卡和许可文件随相应模型压缩包提供；文件 SHA-256 与版本记录见 Release 的清单。
