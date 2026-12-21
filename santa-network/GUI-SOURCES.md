# GUI の参照場面

ゲーム内のどの操作に、どの作品の何を使ったかをまとめた。動画リンクは再生位置を指定している。確認したのは各動画の該当区間。右端はサンタの配送網での設計判断で、参照作品自体の仕様を説明する欄ではない。各作品の画面、コード、ロゴ、音声は収録していない。[SVG・書体・効果音の配布元](CREDITS.md)と[通信技術・ゲームバランスの根拠](DESIGN.md)は別に記載した。

## 配送マップ

|対象|参照した GUI と場面|ここでの採用範囲|
|---|---|---|
|初期配置と余白|[Mini Metro 0:35](https://www.youtube.com/watch?v=-AhFCE_SHt0&t=35s) ・ [Railbound 1:31](https://www.youtube.com/watch?v=5f3Gz0V8u8c&t=91s)|中心に3つの記号。左からサンタ、ルーター、家。縦長の画面ではこの順を上から下に読む。タイトル帯を置かない。|
|地形と路線色|[Mini Metro 1:18](https://www.youtube.com/watch?v=7xXWgC4taoQ&t=78s) ・ [Mini Motorways 5:05](https://www.youtube.com/watch?v=GKqlRgPVmM4&t=305s)|川と林の彩度を抑える。赤と青は専門、黄は地域内の幹線。交差部には白い縁を付ける。|
|初手の方向|[Mini Airways 1:42](https://www.youtube.com/watch?v=kvWxvbSKvTw&t=102s) ・ [Mini Motorways 1:06](https://www.youtube.com/watch?v=GKqlRgPVmM4&t=66s)|子供の家からルーターに向かう点線と矢印。最初の1本がつながるまで時計を進めない。|
|注文と接続状態|[Mini Metro 日本語実況 1:30](https://www.youtube.com/watch?v=7iA-HZKv9pI&t=90s) ・ [Upload Labs 1:55](https://www.youtube.com/watch?v=lrWTS7Hzcq8&t=115s)|家のそばに希望品を図形で示す。色だけに頼らず、未接続の破線、経路なしの感嘆符を使う。|
|回線の予告と確定|[Transport Fever 2 日本語実況 2:57](https://www.youtube.com/watch?v=JiDdROQVnRc&t=177s) ・ [Rail Route 5:34](https://www.youtube.com/watch?v=qLpnsUsQAQA&t=334s)|候補を強調し、確定と同じ折れ線を仮表示。端点はドラッグまたは2点選択。接続後は実線に変わる。|
|つなぎ替え|[Mini Metro 12:36](https://www.youtube.com/watch?v=7xXWgC4taoQ&t=756s) ・ [Rail Route 5:34](https://www.youtube.com/watch?v=qLpnsUsQAQA&t=334s)|既存の回線を直接編集する。家から別のルーターへ引く間だけ古い線を薄く残し、正しい接続先で放した場合に切り替える。|
|往復と混雑|[Mini Metro 12:36](https://www.youtube.com/watch?v=7xXWgC4taoQ&t=756s) ・ [Revolution Idle 1:25](https://www.youtube.com/watch?v=ztaQU4OupYo&t=85s) ・ [Upload Labs 9:04](https://www.youtube.com/watch?v=lrWTS7Hzcq8&t=544s)|封筒と箱の向きに沿って回線が流れる。製作・待機は設備の周りのゲージと点列で示す。|
|新しい家と配達範囲|[Fly Corp 1:52](https://www.youtube.com/watch?v=UiSvtw52N6U&t=112s) ・ [Mini Motorways 日本語実況 6:56](https://www.youtube.com/watch?v=Zw07QJgfWpc&t=416s)|家が現れた位置から輪を広げ、地図を引く。手で移動した場合は表示範囲を維持する。|
|地域の境界、幹線と案内|[OpenTTD 6:58](https://www.youtube.com/watch?v=o-sRb-4ggYo&t=418s) ・ [Rail Route 5:34](https://www.youtube.com/watch?v=qLpnsUsQAQA&t=334s)|地名の位置に AS 番号を置き、地域間の接続を色と線種で区別。地域マップは各地域と相互接続に絞り、選択した地域に移動する。|
|広域表示の記号と移動|[Factorio マップからの拡大](https://wiki.factorio.com/Version_history/0.15.0) ・ [OpenTTD 小地図の移動](https://wiki.openttd.org/en/Manual/Hidden%20features)|縮小時は稼働中の家やルーターを簡潔な記号に切り替え、未接続の家を目立たせる。地域マップでは未接続の地域を優先して表示する。|
|地図の移動、縮尺と全体表示|[Mini Motorways 1:41](https://www.youtube.com/watch?v=eR9ZC-KYz_o&t=101s) ・ [OpenTTD の操作](https://wiki.openttd.org/en/Manual/Game%20interface)|地図の端に縮尺操作をまとめる。ホイール、ピンチ、余白のドラッグ、全体表示を用意する。|
|配線しながら地図を動かす|[OpenTTD の画面端スクロール](https://wiki.openttd.org/en/Archive/Manual/Settings/Autoscroll)|拡大した地図で線を引き、画面端に少し留まると表示範囲を移動する。接続可能な端点の上では移動を止める。|

## プレイ中の表示と建設

|対象|参照した GUI と場面|ここでの採用範囲|
|---|---|---|
|残高と収入|[Upload Labs 日本語実況 0:59](https://www.youtube.com/watch?v=VBngzA-lh90&t=59s) ・ [Antimatter Dimensions 1:28:36](https://www.youtube.com/watch?v=9u3eTWJpQ78&t=5316s)|左上に所持ポイントを最大の数字で置く。単位と秒間収入を小さくし、増減は短く表示する。|
|配達数、評判、対策数|[Bloons TD 6 2:39](https://www.youtube.com/watch?v=fIVF0P-KUE8&t=159s)|残高の下に図形と数だけを並べる。押すと内訳を確認できる。|
|時間操作とメニュー|[Infinitode 2 7:36](https://www.youtube.com/watch?v=nGqBKtQOlv8&t=456s) ・ [Mini Motorways 5:05](https://www.youtube.com/watch?v=GKqlRgPVmM4&t=305s)|右上に再生・停止、倍率、メニュー。時間を止めても地図上で建設できる。|
|次の家の進捗|[Antimatter Dimensions 5:41](https://www.youtube.com/watch?v=9u3eTWJpQ78&t=341s) ・ [Revolution Idle 日本語実況 1:38](https://www.youtube.com/watch?v=Vn0Vtvvn0a8&t=98s)|次の目標は細い目盛りと件数で表示する。目盛りが多い段階では連続した棒にする。|
|入金と異常の通知|[Cookie Clicker 8:12](https://www.youtube.com/watch?v=gobd34AFT18&t=492s) ・ [Upload Labs 9:04](https://www.youtube.com/watch?v=lrWTS7Hzcq8&t=544s)|配達先で加点と遅延を表示。操作を止めずに、重大な予告だけを全体にも表示する。|
|建設欄とキー番号|[Factorio: Space Age 5:50](https://www.youtube.com/watch?v=Fo5Lfa3ydU4&t=350s) ・ [Factorio Quickbar](https://wiki.factorio.com/Quickbar) ・ [shapez 2 0:35](https://www.youtube.com/watch?v=osfGF80gliE&t=35s)|下端の等幅スロット。番号、道具、費用を定位置にし、選択中の道具に印を付ける。|
|サンタのカテゴリ|[Mindustry 3:49](https://www.youtube.com/watch?v=Cyuv8J12iIc&t=229s) ・ [shapez 2 7:11](https://www.youtube.com/watch?v=MqFEuihof9s&t=431s)|サンタ欄の上で先に専門を選ぶ。地図では場所を決めるだけで設置が完了する。|
|購入前の費用、不足時の状態|[Bloons TD 6 2:39](https://www.youtube.com/watch?v=fIVF0P-KUE8&t=159s) ・ [AdVenture Capitalist 1:40](https://www.youtube.com/watch?v=yecrOg71vsE&t=100s)|価格は残高より小さくする。足りない設備を薄くし、購入不能と選択中を区別する。|
|建設中の影とグリッド|[Satisfactory 4:42](https://www.youtube.com/watch?v=C99KoonE5fU&t=282s) ・ [Factory Town 9:08](https://www.youtube.com/watch?v=fPjvuXSatoY&t=548s) ・ [shapez 2 7:25](https://www.youtube.com/watch?v=MqFEuihof9s&t=445s)|設置中だけ補助点と選んだ設備の半透明像。配置後の確認画面や自動選択は出さない。|
|建設の選択と解除|[Factorio Controls](https://wiki.factorio.com/Controls) ・ [Bloons TD 6 2:39](https://www.youtube.com/watch?v=fIVF0P-KUE8&t=159s)|選択中の設備を地図へ運ぶ。クリック選択と建設欄からのドラッグを併用し、Q・Esc・右クリックで解除できる。|
|撤去操作|[OpenTTD 撤去ツール](https://wiki.openttd.org/en/Manual/Landscaping) ・ [Infinitode 2 0:42](https://www.youtube.com/watch?v=nGqBKtQOlv8&t=42s)|撤去を独立した道具にする。取り消せない変更では対象と影響、返金額を確認する。|

## 選択・研究・全体画面

|対象|参照した GUI と場面|ここでの採用範囲|
|---|---|---|
|家、ルーター、サンタ、回線の詳細|[Factorio: Space Age 5:50](https://www.youtube.com/watch?v=Fo5Lfa3ydU4&t=350s) ・ [Upload Labs 日本語実況 11:27](https://www.youtube.com/watch?v=VBngzA-lh90&t=687s)|明示的に選択したときだけ地図の脇に諸元と現在の負荷を表示。家の場合は実際の通り道を地図で強調する。|
|強化前後の比較|[Infinitode 2 0:42](https://www.youtube.com/watch?v=nGqBKtQOlv8&t=42s) ・ [Antimatter Dimensions 5:41](https://www.youtube.com/watch?v=9u3eTWJpQ78&t=341s)|容量と時間の変化、次の費用を同じ位置で比較して購入する。|
|専門の切り替えとルーターの転送先|[Mindustry 6:05](https://www.youtube.com/watch?v=qTdAqS6dPb0&t=365s) ・ [Upload Labs 日本語実況 11:27](https://www.youtube.com/watch?v=VBngzA-lh90&t=687s)|対象設備の設定欄で選ぶ。サービスを止める専門変更に限って影響を表示する。|
|研究ツリーの配置|[Nodebuster 6:15](https://www.youtube.com/watch?v=EVW3OvXP_d0&t=375s) ・ [Civilization VI 2:30](https://www.youtube.com/watch?v=BdHcm_9C30Y&t=150s) ・ [Factorio Research](https://wiki.factorio.com/Research)|起点から経路制御とセキュリティに分岐する。技術を線でつなぎ、前提、解放済み、次に導入できる技術を判別できるようにする。|
|研究内容と購入|[Nodebuster 12:39](https://www.youtube.com/watch?v=EVW3OvXP_d0&t=759s) ・ [Civilization VI 2:30](https://www.youtube.com/watch?v=BdHcm_9C30Y&t=150s)|選んだアイコンに対応する効果、関連年、費用を固定の詳細欄で確認。各系統で次に導入できる技術には残高と同じコインで価格を表示。ロック中も詳細を読める。|
|配送状況の内訳|[Factorio Production statistics](https://wiki.factorio.com/Production_statistics) ・ [Upload Labs 日本語実況 0:59](https://www.youtube.com/watch?v=VBngzA-lh90&t=59s)|プレイ中は要約だけを置き、残高や実績の選択で件数、処理速度、混雑、損失を確認する。|
|通信量のグラフと絞り込み|[Factorio の時間軸と品目の選択](https://wiki.factorio.com/Production_statistics#Filtering_the_graph)|P キーまたは残高で開き、1分・10分・1時間と希望品を指定する。送った手紙と戻ったプレゼントの推移は破線と実線で示し、位置を選ぶと内訳を読める。|
|配達待ちの家から現場へ移動|[OpenTTD の駅一覧](https://wiki.openttd.org/en/Manual/Station%20list)|未接続、経路なし、遅延のある家を優先し、同じ条件なら古い注文から並べる。家の行を選ぶと地図上のその家に移り、詳細を開く。|
|中断、再開、モード切り替え|[Mini Metro 0:16](https://www.youtube.com/watch?v=7xXWgC4taoQ&t=16s) ・ [Mini Motorways 0:04](https://www.youtube.com/watch?v=GKqlRgPVmM4&t=4s)|地図を背後に残す縦並びのメニュー。続き、別モード、やり直しを分ける。|
|効果音、消音、音量|[OpenTTD Game options](https://wiki.openttd.org/en/Manual/Game%20options%20window) ・ [Factorio の消音設定](https://wiki.factorio.com/Version_history/2.0.0)|設定内の1行で音量と消音を変更。操作の区切りごとに違う短い音を使う。|
|遊び方、操作キー、素材表記|[Upload Labs 日本語実況 0:59](https://www.youtube.com/watch?v=VBngzA-lh90&t=59s) ・ [Mini Metro 0:16](https://www.youtube.com/watch?v=7xXWgC4taoQ&t=16s)|操作中の説明を増やさず、メニューから取扱説明とクレジットを開く。|
|やり直し、変更の確認|[Infinitode 2 0:42](https://www.youtube.com/watch?v=nGqBKtQOlv8&t=42s)|影響の説明と確定・取消の2択だけを見せる。新設時には使わない。|
|配達終了と再挑戦|[Nodebuster 6:03](https://www.youtube.com/watch?v=EVW3OvXP_d0&t=363s) ・ [Balatro 10:26](https://www.youtube.com/watch?v=4BNKhS9h58c&t=626s)|今回の配達件数、記録、最後に評判を失った原因、再開操作を一画面に置く。|

## 画面サイズと入力の違い

画面の狭い端末でも同じ道具を同じ順序で並べる。技術の分岐は横長なら左から右、縦長なら上から下へ読む。これらは上記の建設欄と研究ツリーを指やキーボードでも操作できるようにするための調整。OS で動きの軽減を指定した場合は、カメラの補間や反復する装飾を省く。ネットワーク構成、配達の判定、音量は画面サイズに依存しない。
