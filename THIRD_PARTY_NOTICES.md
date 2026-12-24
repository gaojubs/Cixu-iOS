# 第三方许可与署名

根目录的 [LICENSE](LICENSE) 适用于发布者有权按 MITNC-1.0 许可的原创部分。以下第三方代码、数据集和独立内容仍按各自条款提供，不因与程序一起分发而附加 MITNC-1.0 第 2 条的限制。

## 程序和依赖

- [shared/scheduler.js](shared/scheduler.js) 在文件开头保留了 ts-fsrs 6.0.1 的 MIT 声明和 @open-spaced-repetition/srs-kit 1.0.1 的 BSD 3-Clause 声明。
- npm 依赖的准确版本见 [package-lock.json](package-lock.json)。依赖本身由 npm 安装，各自保留原许可。
- Android 版用 ONNX Runtime 1.31.1 运行语音和搜索模型，由 Gradle 从 Maven Central 下载，采用 MIT 许可。声明全文见下文「ONNX Runtime」。
- SF Symbols、系统字体和系统朗读由运行设备提供。本仓库没有复制这些系统字体、符号库或系统语音模型。

## 词库与例句

- [assets/book.json](assets/book.json) 的 `sources` 包含编选方法、原始版本、署名、许可文本以及部分原始文件摘要。词序的选编按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 提供，基础词库及修订数据应与上游来源信息一起保留。
- [assets/reading-edition.json](assets/reading-edition.json) 和 [assets/reading-notes.json](assets/reading-notes.json) 保存修订版新增、移出和改写的内容。词条编号与旧版学习记录保持兼容。
- 词典及词形来自 ECDICT。词汇分级与音标参考 Octanove、CEFR-J、Britfone 与 CMUdict，ECDICT 缺少的音标由 [scripts/phonetics.py](scripts/phonetics.py) 补全。各自的声明见下文，CEFR-J 的署名要求单独保留。
- [assets/examples.json](assets/examples.json) 和修订版例句含 Tatoeba、FLORES、中文维基词典及词序原创内容。保留逐句来源、作者、编号、许可标记与繁简转换记录。不同来源的文本分别遵守各自的使用条件。
- 雅思、托福、GRE 和专八词库由 [scripts/build-decks.py](scripts/build-decks.py) 生成。词目、释义、音标和 [assets/deck-examples.json](assets/deck-examples.json) 的来源见下文「考试词库来源」。
- 小组件从同一词库抽取示例，沿用词库及例句的相应许可。
- 按意思查词的模型和索引（[modules/cixu-widgets/ios/Meaning](modules/cixu-widgets/ios/Meaning)，Android 版的模型在 [modules/cixu-widgets/android](modules/cixu-widgets/android)）由 [scripts/build-meaning.py](scripts/build-meaning.py) 生成，来源见下文「按意思查词的模型」。
- 派生词由 [scripts/build-families.py](scripts/build-families.py) 按构词规则从 ECDICT 的词目中找出，用释义的相近程度筛选，常用词再由 [scripts/families.txt](scripts/families.txt) 增补和剔除。

## 离线音频

`assets/Alba.db` 和 `assets/voice/lines-*.db` 是预合成的 MP3 读音分片。例句朗读沿用相应原文的许可。其余的单词、词组和例句由模型在手机上合成，iPhone 版使用 [modules/cixu-widgets/ios/Voice](modules/cixu-widgets/ios/Voice) 中的 Core ML 模型，Android 版使用 [modules/cixu-widgets/android](modules/cixu-widgets/android) 中的 ONNX 模型，都由 [scripts/build-voice.py](scripts/build-voice.py) 转换而来。语音、语料及制作说明见下文。

## 随包声明原文

以下内容与 [assets/notices.json](assets/notices.json) 中「来源与鸣谢」的对应条目相同。ONNX Runtime 的声明在「程序与调度器许可」的末尾。


### 高中词库来源

    十年高考阅读进阶 · 词序选编

    CC BY-SA 4.0

    https://creativecommons.org/licenses/by-sa/4.0/

    选词与排序、字段格式整理、部分释义重写及编辑原创例句。基于下列开放数据进行筛选与编排。原数据的署名和许可见各项。

    ────────

    ECDICT

    Copyright (c) 2025 Linwei

    https://github.com/skywind3000/ECDICT/tree/39cfb9672c0906b63569e0453c2e6abfb9ab182a

    d1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc

    MIT License

    Copyright (c) 2025 Linwei

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.


    考试标签、两个语料词频排序、释义和主音标。清理专业行、词形、部分冗义和旧式音标，精选条目采用编辑释义。

    ────────

    Octanove Vocabulary Profile C1/C2 1.0

    Octanove Labs

    https://github.com/openlanguageprofiles/olp-en-cefrj/blob/d4e45b75b38f27b30dfc5c44d8c571aec7e7092f/octanove-vocabulary-profile-c1c2-1.0.csv

    18c33a407f2f89f7b8de9671c6d45fe3ea0bce45e7d2d7dcaab48d73e0f7b380

    CC BY-SA 4.0

    https://creativecommons.org/licenses/by-sa/4.0/

    https://github.com/openlanguageprofiles/olp-en-cefrj/blob/d4e45b75b38f27b30dfc5c44d8c571aec7e7092f/README.md

    按词头取已标注义项中的最低级别，用于筛除基础词并限制高阶词。

    ────────

    The CEFR-J Wordlist Version 1.5

    The CEFR-J Wordlist Version 1.5. Compiled by Yukio Tono, Tokyo University of Foreign Studies. Retrieved from http://www.cefr-j.org/download.html on 1/20/2020.

    Tono Laboratory at TUFS (Tokyo University of Foreign Studies)

    https://github.com/openlanguageprofiles/olp-en-cefrj/blob/d4e45b75b38f27b30dfc5c44d8c571aec7e7092f/cefrj-vocabulary-profile-1.5.csv

    b0dd3c635f1c9a4fdf1490c7e5b7c48e8bbe55b652ad0c9860a95f98e10ae498

    CEFR-J vocabulary and grammar profile datasets can be used for research and commercial purposes with no charge, provided that you cite the dataset properly. The copyright belongs to Tono Laboratory at TUFS (Tokyo University of Foreign Studies). Neither CEFR-J nor Open Language Profiles is responsible or liable for any inaccuracies in the dataset or any damage resulting from using the dataset.

    按词头取已标注义项中的最低级别，用于筛除基础词并限制高阶词。

    ────────

    Britfone 3.0.1

    José Llarena

    https://github.com/JoseLlarena/Britfone/tree/1062be14adc96c358f2087ac5449d72130c7a6f4

    59f197e98520856d1cc88e380beb54e4314d8712efc4d588b6778819c502d920

    The MIT License (MIT)

    Copyright (c) by 2017 Jose Llarena

    Permission is hereby granted, free of charge, to any person obtaining a copy of
    this software and associated documentation files (the "Software"), to deal in
    the Software without restriction, including without limitation the rights to
    use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
    the Software, and to permit persons to whom the Software is furnished to do so,
    subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
    FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
    COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
    IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
    CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

    Copyright (C) 1993-2015 Carnegie Mellon University. All rights reserved.

    Redistribution and use in source and binary forms, with or without
    modification, are permitted provided that the following conditions
    are met:

    1. Redistributions of source code must retain the above copyright
       notice, this list of conditions and the following disclaimer.
       The contents of this file are deemed to be source code.

    2. Redistributions in binary form must reproduce the above copyright
       notice, this list of conditions and the following disclaimer in
       the documentation and/or other materials provided with the
       distribution.

    This work was supported in part by funding from the Defense Advanced
    Research Projects Agency, the Office of Naval Research and the National
    Science Foundation of the United States of America, and by member
    companies of the Carnegie Mellon Sphinx Speech Consortium. We acknowledge
    the contributions of many volunteers to the expansion and improvement of
    this dictionary.

    THIS SOFTWARE IS PROVIDED BY CARNEGIE MELLON UNIVERSITY ``AS IS'' AND
    ANY EXPRESSED OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
    THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
    PURPOSE ARE DISCLAIMED.  IN NO EVENT SHALL CARNEGIE MELLON UNIVERSITY
    NOR ITS EMPLOYEES BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
    SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
    LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
    DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
    THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
    (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
    OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.


    补充 ECDICT 缺失或不清晰的读音。保留来源的音素及重音表示；去除音素间的空格。

    ────────

    Tatoeba English CC0

    https://tatoeba.org/en/downloads

    2026-11-21

    c2e2edd063a31cbbc8e416a4858225e934bbb0afff485031821e59f230ccf1ca

    CC0 1.0 Universal

    https://creativecommons.org/publicdomain/zero/1.0/

    https://tatoeba.org/en/sentences/show/{id}


### 考试词库来源

    词序考试词库：雅思、托福、GRE、专八

    选词

    雅思、托福和 GRE 的词目取自 ECDICT 的考试标记，已去掉初中阶段的基础词。专八的词目取自公开词表《英语专业四八级词汇表》中标为八级的词。这份词表只用来判断哪些词属于专八，其中的释义和音标没有收录。
    https://github.com/skywind3000/ECDICT
    https://github.com/mahavivo/english-wordlists

    释义与音标

    释义和音标来自 ECDICT，按词性重新整理，许可全文见“ECDICT 英汉词典”。常见词的释义由词序重新编写，与《十年高考阅读进阶》相同的词沿用该词库的释义。

    例句

    一部分沿用词序已有的双语例句，来源见“双语例句”。其余选自 Tatoeba 的英中句对，由 manythings.org 整理（2026-02-13 版），只选用简体中文的句对，文字未作改动。每条保留两侧的编号、作者和许可，可在 https://tatoeba.org/en/sentences/show/ 后接编号查询。文本采用 CC BY 2.0 France。
    https://www.manythings.org/anki/
    https://tatoeba.org/en/terms_of_use
    https://creativecommons.org/licenses/by/2.0/fr/

    今日推荐

    推荐的单词选自以上词库，释义、例句和译文由词序编写，采用知识共享署名—相同方式共享 4.0 国际许可。
    https://creativecommons.org/licenses/by-sa/4.0/


### 按意思查词的模型

    词序按意思查词：模型与索引

    手机上的小模型把输入的中文变成 128 个数，再与词典里每条释义的数比较，找出意思相近的词。计算全部在手机上完成。

    小模型

    由 BAAI/bge-small-zh-v1.5 裁剪后重新训练：只保留单个汉字、字母和数字，输出改为 128 个数，再转换为 Core ML 格式（iPhone 版）和 ONNX 格式（Android 版）。原模型采用 MIT 许可，全文见下。
    https://huggingface.co/BAAI/bge-small-zh-v1.5

    训练目标与释义索引

    由 Qwen/Qwen3-Embedding-0.6B 算出，该模型采用 Apache License 2.0，不随 App 分发。
    https://huggingface.co/Qwen/Qwen3-Embedding-0.6B

    训练用的词句

    选自 ECDICT、Tatoeba 和常用词表，口语词的解释由词序编写。

    ────────

    MIT License

    Copyright (c) 2022 staoxiao

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.


### ECDICT

    MIT License

    Copyright (c) 2025 Linwei

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.


### 双语例句

    词序《十年高考阅读进阶》双语阅读例句

    词序编写的例句、原创中文译文、用法说明及本次选编采用知识共享署名—相同方式共享 4.0 国际许可。来源字段保留各项公开作品自身的署名及许可。此语料把英语词头与阅读语境相关联。部分英中句对可以同时展示两个词在同一语境中的用法。
    https://creativecommons.org/licenses/by-sa/4.0/

    Tatoeba 社区贡献者

    每条直接对应的英中句对保留 enId、zhId、enAuthor、zhAuthor 和两侧的许可。文字可凭编号在 https://tatoeba.org/en/sentences/show/ 后接相应数字查询。常规文本采用 CC BY 2.0 France，CC0 句子分别标记。zhSimplified 表示中文做了繁简字形转换。早期词库使用的 Tatoeba 英语 CC0 句子也保留了编号，其本次配套中文由词序编写。
    https://tatoeba.org/en/downloads
    https://tatoeba.org/en/terms_of_use
    https://creativecommons.org/licenses/by/2.0/fr/
    https://creativecommons.org/publicdomain/zero/1.0/

    FLORES-200，NLLB Team，2022

    英中对照来自 FLORES-200 的 eng_Latn 与 zho_Hans。每条保留公开开发集 dev 或 devtest、一基行号及随数据提供的维基原文地址。来源文章由维基教科书、维基导游及维基新闻的贡献者编写，中文来自语料对齐译文。FLORES-200 文本按 CC BY-SA 4.0 分发。
    https://github.com/facebookresearch/flores/tree/main/flores200
    https://creativecommons.org/licenses/by-sa/4.0/

    中文维基词典贡献者

    选用中文维基词典英语词条里的双语示例。词头字段可以定位至 https://zh.wiktionary.org/wiki/ 的对应词条，词条历史列出贡献者。文本采用 CC BY-SA 4.0。zhSimplified 表示中文做了繁简字形转换。结构化数据由 Tatu Ylönen 等维护的 Wiktextract 提取，使用 2026-11-01 中文维基词典快照，取自 Kaikki。
    https://kaikki.org/zhwiktionary/rawdata.html
    https://github.com/tatuylonen/wiktextract
    https://creativecommons.org/licenses/by-sa/4.0/


### 补充的音标

    词序补充音标

    ECDICT 没有音标或音标有误的单词，按下面的顺序补全。

    英式发音词表

    Misaki，作者 hexgrad，采用 Apache License 2.0，全文见下。音标已改写成词典所用的写法。
    https://github.com/hexgrad/misaki

    构词规则

    词尾变化、前缀和合成词由已有的音标推出。一部分人名、缩写和俚语由词序手工标注。

    推测

    余下的生僻词由词序训练的小型网络推测。把握不大的不显示，只用于朗读。词组的音标由其中各个单词的音标组成。

    ────────

                                     Apache License
                               Version 2.0, January 2004
                            http://www.apache.org/licenses/

       TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

       1. Definitions.

          "License" shall mean the terms and conditions for use, reproduction,
          and distribution as defined by Sections 1 through 9 of this document.

          "Licensor" shall mean the copyright owner or entity authorized by
          the copyright owner that is granting the License.

          "Legal Entity" shall mean the union of the acting entity and all
          other entities that control, are controlled by, or are under common
          control with that entity. For the purposes of this definition,
          "control" means (i) the power, direct or indirect, to cause the
          direction or management of such entity, whether by contract or
          otherwise, or (ii) ownership of fifty percent (50%) or more of the
          outstanding shares, or (iii) beneficial ownership of such entity.

          "You" (or "Your") shall mean an individual or Legal Entity
          exercising permissions granted by this License.

          "Source" form shall mean the preferred form for making modifications,
          including but not limited to software source code, documentation
          source, and configuration files.

          "Object" form shall mean any form resulting from mechanical
          transformation or translation of a Source form, including but
          not limited to compiled object code, generated documentation,
          and conversions to other media types.

          "Work" shall mean the work of authorship, whether in Source or
          Object form, made available under the License, as indicated by a
          copyright notice that is included in or attached to the work
          (an example is provided in the Appendix below).

          "Derivative Works" shall mean any work, whether in Source or Object
          form, that is based on (or derived from) the Work and for which the
          editorial revisions, annotations, elaborations, or other modifications
          represent, as a whole, an original work of authorship. For the purposes
          of this License, Derivative Works shall not include works that remain
          separable from, or merely link (or bind by name) to the interfaces of,
          the Work and Derivative Works thereof.

          "Contribution" shall mean any work of authorship, including
          the original version of the Work and any modifications or additions
          to that Work or Derivative Works thereof, that is intentionally
          submitted to Licensor for inclusion in the Work by the copyright owner
          or by an individual or Legal Entity authorized to submit on behalf of
          the copyright owner. For the purposes of this definition, "submitted"
          means any form of electronic, verbal, or written communication sent
          to the Licensor or its representatives, including but not limited to
          communication on electronic mailing lists, source code control systems,
          and issue tracking systems that are managed by, or on behalf of, the
          Licensor for the purpose of discussing and improving the Work, but
          excluding communication that is conspicuously marked or otherwise
          designated in writing by the copyright owner as "Not a Contribution."

          "Contributor" shall mean Licensor and any individual or Legal Entity
          on behalf of whom a Contribution has been received by Licensor and
          subsequently incorporated within the Work.

       2. Grant of Copyright License. Subject to the terms and conditions of
          this License, each Contributor hereby grants to You a perpetual,
          worldwide, non-exclusive, no-charge, royalty-free, irrevocable
          copyright license to reproduce, prepare Derivative Works of,
          publicly display, publicly perform, sublicense, and distribute the
          Work and such Derivative Works in Source or Object form.

       3. Grant of Patent License. Subject to the terms and conditions of
          this License, each Contributor hereby grants to You a perpetual,
          worldwide, non-exclusive, no-charge, royalty-free, irrevocable
          (except as stated in this section) patent license to make, have made,
          use, offer to sell, sell, import, and otherwise transfer the Work,
          where such license applies only to those patent claims licensable
          by such Contributor that are necessarily infringed by their
          Contribution(s) alone or by combination of their Contribution(s)
          with the Work to which such Contribution(s) was submitted. If You
          institute patent litigation against any entity (including a
          cross-claim or counterclaim in a lawsuit) alleging that the Work
          or a Contribution incorporated within the Work constitutes direct
          or contributory patent infringement, then any patent licenses
          granted to You under this License for that Work shall terminate
          as of the date such litigation is filed.

       4. Redistribution. You may reproduce and distribute copies of the
          Work or Derivative Works thereof in any medium, with or without
          modifications, and in Source or Object form, provided that You
          meet the following conditions:

          (a) You must give any other recipients of the Work or
              Derivative Works a copy of this License; and

          (b) You must cause any modified files to carry prominent notices
              stating that You changed the files; and

          (c) You must retain, in the Source form of any Derivative Works
              that You distribute, all copyright, patent, trademark, and
              attribution notices from the Source form of the Work,
              excluding those notices that do not pertain to any part of
              the Derivative Works; and

          (d) If the Work includes a "NOTICE" text file as part of its
              distribution, then any Derivative Works that You distribute must
              include a readable copy of the attribution notices contained
              within such NOTICE file, excluding those notices that do not
              pertain to any part of the Derivative Works, in at least one
              of the following places: within a NOTICE text file distributed
              as part of the Derivative Works; within the Source form or
              documentation, if provided along with the Derivative Works; or,
              within a display generated by the Derivative Works, if and
              wherever such third-party notices normally appear. The contents
              of the NOTICE file are for informational purposes only and
              do not modify the License. You may add Your own attribution
              notices within Derivative Works that You distribute, alongside
              or as an addendum to the NOTICE text from the Work, provided
              that such additional attribution notices cannot be construed
              as modifying the License.

          You may add Your own copyright statement to Your modifications and
          may provide additional or different license terms and conditions
          for use, reproduction, or distribution of Your modifications, or
          for any such Derivative Works as a whole, provided Your use,
          reproduction, and distribution of the Work otherwise complies with
          the conditions stated in this License.

       5. Submission of Contributions. Unless You explicitly state otherwise,
          any Contribution intentionally submitted for inclusion in the Work
          by You to the Licensor shall be under the terms and conditions of
          this License, without any additional terms or conditions.
          Notwithstanding the above, nothing herein shall supersede or modify
          the terms of any separate license agreement you may have executed
          with Licensor regarding such Contributions.

       6. Trademarks. This License does not grant permission to use the trade
          names, trademarks, service marks, or product names of the Licensor,
          except as required for reasonable and customary use in describing the
          origin of the Work and reproducing the content of the NOTICE file.

       7. Disclaimer of Warranty. Unless required by applicable law or
          agreed to in writing, Licensor provides the Work (and each
          Contributor provides its Contributions) on an "AS IS" BASIS,
          WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
          implied, including, without limitation, any warranties or conditions
          of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
          PARTICULAR PURPOSE. You are solely responsible for determining the
          appropriateness of using or redistributing the Work and assume any
          risks associated with Your exercise of permissions under this License.

       8. Limitation of Liability. In no event and under no legal theory,
          whether in tort (including negligence), contract, or otherwise,
          unless required by applicable law (such as deliberate and grossly
          negligent acts) or agreed to in writing, shall any Contributor be
          liable to You for damages, including any direct, indirect, special,
          incidental, or consequential damages of any character arising as a
          result of this License or out of the use or inability to use the
          Work (including but not limited to damages for loss of goodwill,
          work stoppage, computer failure or malfunction, or any and all
          other commercial damages or losses), even if such Contributor
          has been advised of the possibility of such damages.

       9. Accepting Warranty or Additional Liability. While redistributing
          the Work or Derivative Works thereof, You may choose to offer,
          and charge a fee for, acceptance of support, warranty, indemnity,
          or other liability obligations and/or rights consistent with this
          License. However, in accepting such obligations, You may act only
          on Your own behalf and on Your sole responsibility, not on behalf
          of any other Contributor, and only if You agree to indemnify,
          defend, and hold each Contributor harmless for any liability
          incurred by, or claims asserted against, such Contributor by reason
          of your accepting any such warranty or additional liability.

       END OF TERMS AND CONDITIONS


### Alba 英式发音

    词序内置词条英式发音 · Alba

    初版词库中的单词使用 Piper 的 en_GB-alba-medium 神经语音模型单独合成。生成步骤包括根据音素对齐裁去多余的首尾停顿，并将单声道音频编码为 Ogg Vorbis。iOS 版将这 3,000 条 Ogg Vorbis 读音逐条转码为 22,050 Hz 的单声道 MP3，在编码前为较强的声音保留峰值余量。语速、音高与词条顺序保持不变。Alba.db 按顺序存放独立的 MP3 片段，Alba.json 记录每个词在音频包中的起始字节与长度。这部分只含预先合成的读音及索引。

    Piper 生成工具项目
    https://github.com/OHF-Voice/piper1-gpl

    合成音色为 rhasspy/piper-voices 的 Alba，使用版本
    5ec43b186ef915a195d3ddbcfd9916e76c503c3f
    https://huggingface.co/rhasspy/piper-voices/blob/5ec43b186ef915a195d3ddbcfd9916e76c503c3f/en/en_GB/alba/medium/MODEL_CARD

    训练语料 Alba speech corpus（2019），由 Cassia Valentini-Botinhao 与 Junichi Yamagishi 发布于爱丁堡大学。模型卡列出此语料的许可协议为 Creative Commons Attribution 4.0 International。
    https://doi.org/10.7488/ds/2506
    https://creativecommons.org/licenses/by/4.0/

    根据模型卡，Alba 在 Hi-Fi TTS 的英语 92 号基础音色上微调，原始朗读者为 Cori Samuel。Hi-Fi TTS 语料由 Evelina Bakhturina、Vitaly Lavrukhin、Boris Ginsburg 和 Yang Zhang 发布，采用 CC BY 4.0。
    https://www.openslr.org/109/

    初版词库中的 4,741 条英文例句按原文去重，使用同一 Piper Alba 模型离线合成 4,219 段英式朗读。每段保留完整首尾，编码为 22,050 Hz、40 kbps 单声道 MP3。音频按需分片加载，例句原文的作者、来源及许可见「双语例句」及各句来源记录。朗读音频按对应原文许可提供。

    北京阅读修订版保留原始音频包，方便继续复习已学过的旧词。另用相同模型离线合成 130 个新词和 164 条新例句，保存为独立的单声道 MP3 片段。

    没有预先合成读音的单词、词组和例句，由同一个 Alba 模型在手机上直接合成，不需要联网。scripts/build-voice.py 读出 en_GB-alba-medium.onnx 的权重，按原来的网络结构写成两个模型，iPhone 版为 Core ML 格式，Android 版为 ONNX 格式。权重以 16 位保存，运算仍为 32 位。朗读依据软件自带的音标，软件不含 Piper 或 eSpeak NG 的程序代码。


### ONNX Runtime

    ONNX Runtime 1.31.1

    Android 版用它运行语音和搜索模型。编入其中的其他组件及各自的许可列在 ThirdPartyNotices.txt 中。
    https://github.com/microsoft/onnxruntime
    https://github.com/microsoft/onnxruntime/blob/v1.31.1/ThirdPartyNotices.txt

    MIT License

    Copyright (c) Microsoft Corporation

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.
