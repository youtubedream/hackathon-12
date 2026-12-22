# GUI の参照場面

ゲーム内のどの操作に、どの作品の何を使ったかをまとめた。動画リンクは再生位置を指定している。確認したのは各動画の該当区間。右端はサンタの配送網での設計判断で、参照作品自体の仕様を説明する欄ではない。各作品の画面、コード、ロゴ、音声は収録していない。[SVG・書体・効果音の配布元](CREDITS.md)と[通信技術・ゲームバランスの根拠](DESIGN.md)は別に記載した。

## 配送マップ

|対象|参照した GUI と場面|ここでの採用範囲|
|---|---|---|
|初期配置と余白|[Mini Metro 0:35](https://www.youtube.com/watch?v=-AhFCE_SHt0&t=35s) ・ [Railbound 1:31](https://www.youtube.com/watch?v=5f3Gz0V8u8c&t=91s)|中心に3つの記号。左からサンタ、ルーター、家。縦長の画面ではこの順を上から下に読む。タイトル帯を置かない。|
|地形と路線色|[Mini Metro 1:18](https://www.youtube.com/watch?v=7xXWgC4taoQ&t=78s) ・ [Mini Motorways 5:05](https://www.youtube.com/watch?v=GKqlRgPVmM4&t=305s)|川・湖・森は世界ごとに作り、彩度を抑える。赤と青は専門、黄は地域内の幹線。交差部には白い縁を付ける。|
|初手の方向|[Mini Airways 1:42](https://www.youtube.com/watch?v=kvWxvbSKvTw&t=102s) ・ [Mini Motorways 1:06](https://www.youtube.com/watch?v=GKqlRgPVmM4&t=66s)|子供の家から拠点ルーターに向かう点線と矢印。家とサンタには別々の LAN 番号を表示。最初の1本がつながるまで時計を進めない。|
|注文と接続状態|[Mini Metro 日本語実況 1:30](https://www.youtube.com/watch?v=7iA-HZKv9pI&t=90s) ・ [Upload Labs 1:55](https://www.youtube.com/watch?v=lrWTS7Hzcq8&t=115s)|家のそばに希望品を図形で示す。色だけに頼らず、未接続の破線、経路なしの感嘆符を使う。|
|回線の予告と確定|[Transport Fever 2 日本語実況 2:57](https://www.youtube.com/watch?v=JiDdROQVnRc&t=177s) ・ [Rail Route 5:34](https://www.youtube.com/watch?v=qLpnsUsQAQA&t=334s)|候補を強調し、確定と同じ折れ線を仮表示。端点はドラッグまたは2点選択。接続後は実線に変わる。|
|つなぎ替え|[Mini Metro 12:36](https://www.youtube.com/watch?v=7xXWgC4taoQ&t=756s) ・ [Rail Route 5:34](https://www.youtube.com/watch?v=qLpnsUsQAQA&t=334s)|既存の回線を直接編集する。家から別のルーターへ引く間だけ古い線を薄く残し、正しい接続先で放した場合に切り替える。|
|往復と混雑|[Mini Metro 12:36](https://www.youtube.com/watch?v=7xXWgC4taoQ&t=756s) ・ [Revolution Idle 1:25](https://www.youtube.com/watch?v=ztaQU4OupYo&t=85s) ・ [Upload Labs 9:04](https://www.youtube.com/watch?v=lrWTS7Hzcq8&t=544s)|封筒と箱の向きに沿って回線が流れる。製作・待機は設備の周りのゲージと点列で示す。|
|新しい家と配達範囲|[Fly Corp 1:52](https://www.youtube.com/watch?v=UiSvtw52N6U&t=112s) ・ [Mini Motorways 日本語実況 6:56](https://www.youtube.com/watch?v=Zw07QJgfWpc&t=416s)|家が現れた位置から輪を広げ、地図を引く。手で移動した場合は表示範囲を維持する。|
|地域の境界、幹線と案内|[OpenTTD 6:58](https://www.youtube.com/watch?v=o-sRb-4ggYo&t=418s) ・ [Rail Route 5:34](https://www.youtube.com/watch?v=qLpnsUsQAQA&t=334s)|地域の境界に地域番号を、ISP に AS 番号を表示し、地域間の接続を色と線種で区別。地域マップは町を真上から見た平らな区画で並べ、線を道のように描く。選んだ町に移動する。|
|広域表示の記号と移動|[Factorio マップからの拡大](https://wiki.factorio.com/Version_history/0.15.0) ・ [OpenTTD 小地図の移動](https://wiki.openttd.org/en/Manual/Hidden%20features)|縮小時は稼働中の家やルーターを簡潔な記号に切り替え、未接続の家を目立たせる。地域マップでは、まだ届いていない家に印を付け、町の名札に残りの軒数を出す。町を囲んで選ぶと、同じ位置に基地局をまとめて置ける。|
|地図の移動、縮尺と全体表示|[Mini Motorways 1:41](https://www.youtube.com/watch?v=eR9ZC-KYz_o&t=101s) ・ [OpenTTD の操作](https://wiki.openttd.org/en/Manual/Game%20interface)|地図の端に縮尺操作をまとめる。ホイール押下で移動、回転で拡大縮小。タッチでは余白のドラッグとピンチを使う。|
|配線しながら地図を動かす|[OpenTTD の画面端スクロール](https://wiki.openttd.org/en/Archive/Manual/Settings/Autoscroll)|拡大した地図で線を引き、画面端に少し留まると表示範囲を移動する。接続可能な端点の上では移動を止める。|

## プレイ中の表示と建設

|対象|参照した GUI と場面|ここでの採用範囲|
|---|---|---|
|残高と収入|[Upload Labs 日本語実況 0:59](https://www.youtube.com/watch?v=VBngzA-lh90&t=59s) ・ [Antimatter Dimensions 1:28:36](https://www.youtube.com/watch?v=9u3eTWJpQ78&t=5316s)|左上に残高を最大の数字で置く。単位と秒間収入を小さくし、増減は短く表示する。|
|配達数、評判、対策数|[Bloons TD 6 2:39](https://www.youtube.com/watch?v=fIVF0P-KUE8&t=159s)|残高の下に図形と数だけを並べる。押すと内訳を確認できる。|
|時間操作とメニュー|[Infinitode 2 7:36](https://www.youtube.com/watch?v=nGqBKtQOlv8&t=456s) ・ [Mini Motorways 5:05](https://www.youtube.com/watch?v=GKqlRgPVmM4&t=305s)|右上に再生・停止、倍率、メニュー。時間を止めても地図上で建設できる。|
|次の家の進捗|[Antimatter Dimensions 5:41](https://www.youtube.com/watch?v=9u3eTWJpQ78&t=341s) ・ [Revolution Idle 日本語実況 1:38](https://www.youtube.com/watch?v=Vn0Vtvvn0a8&t=98s)|次の目標は細い目盛りと件数で表示する。目盛りが多い段階では連続した棒にする。|
|入金と異常の通知|[Cookie Clicker 8:12](https://www.youtube.com/watch?v=gobd34AFT18&t=492s) ・ [Upload Labs 9:04](https://www.youtube.com/watch?v=lrWTS7Hzcq8&t=544s)|配達先で加点と遅延を表示。操作を止めずに、重大な予告だけを全体にも表示する。|
|建設欄とキー番号|[Factorio: Space Age 5:50](https://www.youtube.com/watch?v=Fo5Lfa3ydU4&t=350s) ・ [Factorio Quickbar](https://wiki.factorio.com/Quickbar) ・ [shapez 2 0:35](https://www.youtube.com/watch?v=osfGF80gliE&t=35s)|下端の等幅スロット。番号、道具、費用を定位置にし、選択中の道具に印を付ける。|
|サンタのカテゴリ|[Mindustry 3:49](https://www.youtube.com/watch?v=Cyuv8J12iIc&t=229s) ・ [shapez 2 7:11](https://www.youtube.com/watch?v=MqFEuihof9s&t=431s) ・ [Factorio のヒント](https://factorio.com/blog/post/fff-361)|専門を選んでから地図に置く。初めてゲーム機の注文が来たときにカテゴリを光らせ、開いたら専門へ案内を移す。|
|購入前の費用、不足時の状態|[Bloons TD 6 2:39](https://www.youtube.com/watch?v=fIVF0P-KUE8&t=159s) ・ [AdVenture Capitalist 1:40](https://www.youtube.com/watch?v=yecrOg71vsE&t=100s)|価格は残高より小さくする。足りない設備を薄くし、購入不能と選択中を区別する。|
|建設中の影とグリッド|[Satisfactory 4:42](https://www.youtube.com/watch?v=C99KoonE5fU&t=282s) ・ [Factory Town 9:08](https://www.youtube.com/watch?v=fPjvuXSatoY&t=548s) ・ [shapez 2 7:25](https://www.youtube.com/watch?v=MqFEuihof9s&t=445s)|設置中だけ補助点と選んだ設備の半透明像。配置後の確認画面や自動選択は出さない。|
|建設の選択と解除|[Factorio Controls](https://wiki.factorio.com/Controls) ・ [Bloons TD 6 2:39](https://www.youtube.com/watch?v=fIVF0P-KUE8&t=159s)|選択中の設備を地図へ運ぶ。クリック選択と建設欄からのドラッグを併用し、Q・Esc・右クリックで解除できる。|
|撤去操作と影響範囲|[OpenTTD 撤去ツール](https://wiki.openttd.org/en/Manual/Landscaping) ・ [Satisfactory Build Gun](https://satisfactory.wiki.gg/wiki/Build_Gun#Dismantle_mode)|消しゴムで対象を指すと、一緒に外れる線が赤くなる。回線の本数、返金、失う注文と評判、迂回できる件数を確定前に示す。|
|撤去の長押しと中止|[Satisfactory Dismantle mode](https://satisfactory.wiki.gg/wiki/Build_Gun#Dismantle_mode) ・ [Factorio 採掘操作](https://wiki.factorio.com/Controls)|対象に照準を合わせて押し続ける操作を採用。輪が一周するまでの時間をこのゲームでは0.56秒とした。指を離すか、ずらすと中止する。|

## 選択・研究・全体画面

|対象|参照した GUI と場面|ここでの採用範囲|
|---|---|---|
|設備の周囲の操作|[Kingdom Rush 0:15](https://www.youtube.com/watch?v=tU8rZxYXtiM&t=15s) ・ [Kingdom Rush 1:21](https://www.youtube.com/watch?v=9-lfBGtHnZI&t=81s)|拡大した地図では、設備の周りに使える操作だけを並べる。家や注文に重なりにくい角度を選ぶ。|
|家、ルーター、サンタ、回線の詳細|[The Battle of Polytopia 2:10](https://www.youtube.com/watch?v=b8XxZ-rHL9U&t=130s) ・ [Upload Labs 日本語実況 11:27](https://www.youtube.com/watch?v=VBngzA-lh90&t=687s)|選択中は下端の建設欄を対象の情報に切り替える。回線と両端を強調し、強化と撤去を同じ欄に収める。縮小時や設備が画面端にあるときは、設備の操作もここへ移す。家なら配送元へ至る経路を地図に残す。|
|強化前後の比較|[Kingdom Rush 1:21](https://www.youtube.com/watch?v=9-lfBGtHnZI&t=81s) ・ [Antimatter Dimensions 5:41](https://www.youtube.com/watch?v=9u3eTWJpQ78&t=341s)|強化の矢印に費用を添える。矢印にポインターやキーボードのフォーカスを合わせると、容量と所要時間の変化を下端に示す。|
|専門の切り替えと家の接続先|[Mindustry 6:05](https://www.youtube.com/watch?v=qTdAqS6dPb0&t=365s) ・ [The Battle of Polytopia 2:10](https://www.youtube.com/watch?v=b8XxZ-rHL9U&t=130s)|下端の専用欄でサンタの専門と家の接続先を選ぶ。ある専門の最後のサンタを変更するときは、受付が止まる家の数と確定操作をその場に出す。|
|研究ツリーの配置|[The Battle of Polytopia 0:43](https://www.youtube.com/watch?v=b8XxZ-rHL9U&t=43s) ・ [Nodebuster 6:20](https://www.youtube.com/watch?v=EVW3OvXP_d0&t=380s) ・ [Factorio Research](https://wiki.factorio.com/Research)|下の IP から左に経路制御、右にセキュリティを伸ばす。通信の規格ではない建設の2つは、上に離して置く。四角と丸で系統を、塗りとチェック、価格、鍵で導入状況を区別する。|
|研究の前提と枝の移動|[The Battle of Polytopia 1:19](https://www.youtube.com/watch?v=b8XxZ-rHL9U&t=79s) ・ [Nodebuster 12:39](https://www.youtube.com/watch?v=EVW3OvXP_d0&t=759s)|未解放の技術も選択でき、前提名を押すと一つ手前の技術へ戻る。次に買える技術までの線に流れを付ける。|
|研究内容と購入|[Nodebuster 12:39](https://www.youtube.com/watch?v=EVW3OvXP_d0&t=759s) ・ [Civilization VI 2:30](https://www.youtube.com/watch?v=BdHcm_9C30Y&t=150s)|選んだ技術の関連年と効果、残高、導入費用か不足額を同時に読めるようにする。対策には需要の倍率も添える。|
|研究効果の実演|[Factorio 開発記事 The Simulation](https://factorio.com/blog/post/fff-361)|技術を選ぶと地図と同じ記号で手紙の動きを実演する。たとえば OSPF なら混雑した上の経路を避けて下の回線を通る。表示中に本編の時間は進まない。|
|配送状況の内訳|[Factorio Production statistics](https://wiki.factorio.com/Production_statistics) ・ [Upload Labs 日本語実況 0:59](https://www.youtube.com/watch?v=VBngzA-lh90&t=59s)|プレイ中は要約だけを置き、残高や実績の選択で件数、処理速度、混雑、損失を確認する。|
|通信量のグラフと絞り込み|[Factorio の時間軸と品目の選択](https://wiki.factorio.com/Production_statistics#Filtering_the_graph)|P キーまたは残高で開き、1分・10分・1時間と希望品を指定する。送った手紙と戻ったプレゼントの推移は破線と実線で示し、位置を選ぶと内訳を読める。|
|配達待ちの家から現場へ移動|[OpenTTD の駅一覧](https://wiki.openttd.org/en/Manual/Station%20list)|未接続、経路なし、遅延のある家を優先し、同じ条件なら古い注文から並べる。家の行を選ぶと地図上のその家に移り、詳細を開く。|
|中断、再開、モード切り替え|[Mini Metro 0:16](https://www.youtube.com/watch?v=7xXWgC4taoQ&t=16s) ・ [Mini Motorways 0:04](https://www.youtube.com/watch?v=GKqlRgPVmM4&t=4s) ・ [Factorio の操作設定](https://wiki.factorio.com/Controls)|地図を背後に残す縦並びのメニュー。音量と並べて、地図移動に使うマウスボタンをホイール押下と左クリックから選べるようにした。|
|効果音、消音、音量|[OpenTTD Game options](https://wiki.openttd.org/en/Manual/Game%20options%20window) ・ [Factorio の消音設定](https://wiki.factorio.com/Version_history/2.0.0)|設定内の1行で音量と消音を変更。操作の区切りごとに違う短い音を使う。|
|遊び方、操作キー、素材表記|[Factorio 開発記事 Tips and tricks](https://factorio.com/blog/post/fff-361) ・ [Mini Metro 0:16](https://www.youtube.com/watch?v=7xXWgC4taoQ&t=16s)|必要なときに目次から1項目を開く。配線や撤去の動きを地図と同じ記号で実演する。参考作品とライセンスも同じ目次を使う。|
|やり直しの確認|[Mini Metro 0:16](https://www.youtube.com/watch?v=7xXWgC4taoQ&t=16s) ・ [Mini Motorways 28:45](https://www.youtube.com/watch?v=REMsoZhl1Gg&t=1725s)|メニューと再挑戦の並べ方を参考にした。配送網を消すときは、消える家の数を示して「戻る」を先に置く。|
|配達終了と最後の家|[Mini Metro 34:34](https://www.youtube.com/watch?v=u6Y7C8SSrto&t=2074s) ・ [Mini Metro 10:48](https://www.youtube.com/watch?v=CTfaTO10Rus&t=648s)|評判が尽きた瞬間の路線を残す。最後の原因が特定の注文に結び付くときは、その家を囲んで希望品と番号を表示する。|
|結果の強弱と再挑戦|[Mini Motorways 28:45](https://www.youtube.com/watch?v=REMsoZhl1Gg&t=1725s) ・ [Nodebuster 6:03](https://www.youtube.com/watch?v=EVW3OvXP_d0&t=363s)|建設欄を消し、配達数を最も大きく表示する。記録、経過時間と終了理由を続け、「もう一度」と「配送記録」から次の操作を選べるようにした。|

## 画面サイズと入力の違い

建設欄の道具と研究の左右の系統は画面の向きが変わっても同じ順で並ぶ。縦画面の研究は2本の枝を上へ伸ばし、建設を間に挟み、効果の実演と購入操作を枝の下に置く。配送終了時は最後の地図を上、記録を下に並べる。極端に低い画面では研究の実演を省く。OS で動きの軽減を指定した場合は、カメラの補間や反復する装飾を抑える。
