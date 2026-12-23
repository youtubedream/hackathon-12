# 素材と配布条件

SVG はローカルの `assets/icons.js` にシンボルとして収録しています。ゲーム中に外部サイトから取得するものはありません。個々の素材の著作権とライセンスは各制作者に帰属します。

## アイコン

- [Twemoji](https://github.com/jdecked/twemoji) の Coin（U+1FA99）。Twitter, Inc. and other contributors。[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) で公開されているグラフィックです。色を変更し、コインの図柄は下記の星に差し替えました。[ライセンス全文](assets/licenses/twemoji.txt)。配布元の [@twemoji/svg](https://github.com/boywithkeyboard/twemoji_svg) 15.0.0 の [MIT 表記](assets/licenses/twemoji-package.txt) も同梱しています。
- サンタ、子供の家、配送速度の小包、雪山・集落・樹木、契約と夜明けの風景を Stanter net 用に SVG と Canvas で描きました。
- 画面に出るドット絵（`pixel-art.js`・`pixel-sprites.js`・`pixel-land.js`・`pixel-map.js`・`pixel-scenes.js`・`pixel-globe.js`）は、すべてこのゲームのために描いたものです。人物、動物、建物、アイコン、地形は 1 ドットずつコードで描いており、外部の画像は使っていません。
- [Lucide](https://lucide.dev/) 1.94.0。Lucide Contributors / Feather。[ISC・MIT](assets/licenses/lucide.txt)。封筒、ギフトの外枠、消しゴム、設定、研究、ヘルプなど。シンボル化し、色と線幅を調整しました。
- [Material Design Icons](https://pictogrammers.com/library/mdi/) 7.4.47。Pictogrammers。[配布条件](assets/licenses/mdi.txt)・[Apache 2.0](assets/licenses/apache-2.0.txt)。クマ、ゲームパッド、松、星、手、回線、無線、時間操作、盾など。色、表示範囲、組み合わせを調整しました。

- 地域マップ（`atlas.js`）、地球（`earth.js` が計算で作り、`planet.js` が描く）、地球のボタン、`i-tower`（PR #34 で描いたもの）・`i-auto`・`i-rebuild`・`i-earth`・`i-crossroads`・`i-move`・`i-moon`・`i-sun`、にせの手紙の印は、このゲームのために描いた図です。大陸・国・町はすべて架空で、外部の地図データは使っていません。

## 書体

- [Outfit](https://github.com/Outfitio/Outfit-Fonts) の可変ウェイト Latin WOFF2。The Outfit Project Authors。[SIL Open Font License 1.1](assets/licenses/outfit.txt)。Fontsource 5.3.1。
- [M PLUS Rounded 1c](https://fonts.google.com/specimen/M+PLUS+Rounded+1c) の日本語 Bold WOFF2。The Rounded M+ Project Authors。[SIL Open Font License 1.1](assets/licenses/rounded.txt)。Fontsource 5.3.1 から使用する文字を抽出しました。
- [Fusion Pixel Font](https://github.com/TakWolf/fusion-pixel-font) の 12px・10px プロポーショナル（日本語）。TakWolf ほか、ark-pixel・cubic-11・galmuri・boutique-bitmap-9x9 の各制作者。[SIL Open Font License 1.1](assets/licenses/fusion-pixel.txt)。画面の文字に使用しています。JIS 第1水準の漢字、かな、英数字とこのゲームで使う文字を抽出し、元の書体にない「−」「∞」「✓」「√」「‹」「›」を描き足しました。

## 音

[Wyzowl SFX Kit 1.0.0](https://github.com/wyzowl/sfx-kit) の効果音を [@fastmotion/sfx 0.7.0](https://www.npmjs.com/package/@fastmotion/sfx) 経由で取得しました。素材は [CC0 1.0](assets/licenses/sfx.txt) です。音の前後の無音、ピッチ、音量と帯域を調整し、24 kHz、モノラルの WAV に変換して `assets/sounds.js` に収録しています。

|用途|元の音源名|
|---|---|
|操作|click-button-soft|
|配線|click-latch-soft|
|設置|foley-wood-touch|
|撤去|props-book-close|
|強化|mechanical-latch-light|
|初配達・節目|notification-success-warm|
|家の出現|pop-small-in|
|警告|notification-failure-knock|

## 参照した作品

画面と操作に関するゲーム別の参照先は [GUI-SOURCES.md](GUI-SOURCES.md) に掲載しています。各動画は外部サイトへのリンクです。参考ゲームの音源、画像、ソースコードは同梱していません。
