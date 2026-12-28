import { settings } from './store.js';

// UI strings. ja = Japanese, zh = Traditional Chinese (Taiwan usage), en = English.
// Story text lives in script.js. After changing any text run tools/subset_fonts.py: the shipped fonts only hold the glyphs in use.

const STRINGS = {

	// title
	'title.tagline': { ja: '23時41分、雨。\n湊が、プリンを食べたいと言う。', zh: '23:41，雨。弟弟說，想吃布丁。', en: '11:41 p.m. and raining.\nMinato wants pudding.' },
	'menu.start': { ja: 'はじめる', zh: '開始', en: 'Start' },
	'menu.stamps': { ja: 'スタンプカード', zh: '集點卡', en: 'Stamp card' },
	'menu.settings': { ja: '設定', zh: '設定', en: 'Settings' },
	'load.label': { ja: '準備中', zh: '準備中', en: 'Getting ready' },

	// in-game
	'hud.memo': { ja: 'メモ', zh: '清單', en: 'List' },
	'hud.errand': { ja: 'おつかいメモ', zh: '跑腿清單', en: 'Errand list' },
	'hud.money': { ja: '所持金', zh: '身上有', en: 'Cash' },
	'hud.total': { ja: '合計', zh: '合計', en: 'Total' },
	'leave.kb': { ja: 'おわるときは Esc', zh: '想結束時按 Esc', en: 'Press Esc to finish' },
	'leave.pad': { ja: 'おわるときは Start', zh: '想結束時按 Start', en: 'Press Start to finish' },
	'leave.touch': { ja: 'おわるときは左上のボタン', zh: '想結束時點左上角按鈕', en: 'To finish, tap pause (top left)' },
	'hud.optional': { ja: 'できれば', zh: '可以的話', en: 'if you can' },
	'hint.walk': { ja: '歩く', zh: '走路', en: 'Walk' },
	'hint.run': { ja: '走る', zh: '跑步', en: 'Run' },
	'hint.act': { ja: 'しらべる', zh: '查看', en: 'Check' },
	'hint.umbrella': { ja: '傘', zh: '雨傘', en: 'Umbrella' },
	'hint.look': { ja: '見まわす', zh: '看四周', en: 'Look around' },
	'hint.memo': { ja: 'メモ', zh: '清單', en: 'List' },
	'hint.photo': { ja: '写真', zh: '拍照', en: 'Photo' },
	'hint.pause': { ja: 'ひとやすみ', zh: '暫停', en: 'Pause' },
	'hint.drag': { ja: 'ドラッグ', zh: '拖曳', en: 'Drag' },
	'hint.left': { ja: '左側', zh: '左側', en: 'Left side' },
	'hint.right': { ja: '右側', zh: '右側', en: 'Right side' },
	'hint.stick': { ja: 'スティック', zh: '搖桿', en: 'Stick' },
	'say.next': { ja: 'つづき', zh: '繼續', en: 'Next' },
	'skip.hold': { ja: '長押しでスキップ', zh: '長按略過', en: 'Hold to skip' },

	// phone
	'phone.new': { ja: '新着メッセージ', zh: '新訊息', en: 'New message' },
	'phone.read': { ja: '既読', zh: '已讀', en: 'Read' },
	'phone.now': { ja: '今', zh: '現在', en: 'now' },
	'phone.close': { ja: 'スマホをしまう', zh: '收起手機', en: 'Put the phone away' },
	'phone.input': { ja: 'メッセージ', zh: '訊息', en: 'Message' },

	// ATM
	'atm.bank': { ja: 'ツキマート銀行', zh: 'ツキマート銀行', en: 'TSUKI MART BANK' },
	'atm.hello': { ja: 'いらっしゃいませ', zh: '歡迎使用', en: 'Welcome' },
	'atm.choose': { ja: 'お引き出しの金額を押してください', zh: '請選擇提款金額', en: 'How much would you like?' },
	'atm.balance': { ja: '残高', zh: '餘額', en: 'Balance' },
	'atm.cancel': { ja: '取消', zh: '取消', en: 'Cancel' },
	'atm.busy': { ja: 'お取り扱い中です', zh: '交易處理中', en: 'Processing' },
	'atm.wait': { ja: 'そのままお待ちください', zh: '請稍候', en: 'Just a moment, please' },
	'atm.take': { ja: '紙幣をお取りください', zh: '請取出鈔票', en: 'Don\'t forget your cash' },
	'atm.takeKey': { ja: '受け取る', zh: '取出鈔票', en: 'Take it' },
	'atm.done': { ja: 'ご利用ありがとうございました', zh: '謝謝您的使用', en: 'Thank you' },
	'atm.fail': { ja: 'ただいまお取り扱いできません', zh: '目前無法使用', en: 'Sorry, that\'s not available right now' },

	'atm.yen': { ja: '{n}円', zh: '{n} 圓', en: '¥{n}' },

	// register
	'reg.title': { ja: 'お会計', zh: '結帳', en: 'Checkout' },
	'reg.count': { ja: '{n}点', zh: '{n} 件', en: '{n} items' },
	'reg.count1': { ja: '1点', zh: '1 件', en: '1 item' },
	'reg.have': { ja: '所持金', zh: '身上有', en: 'You have' },
	'reg.add': { ja: '肉まんも、ひとつ', zh: '再加一顆肉包', en: 'Add a pork bun' },
	'reg.pay': { ja: '支払う', zh: '付款', en: 'Pay' },
	'reg.cancel': { ja: 'あとにする', zh: '等一下再結', en: 'Not yet' },
	'reg.short': { ja: 'お金が足りません', zh: '錢不夠', en: 'Not enough cash' },
	'reg.busy': { ja: 'お会計中です', zh: '結帳中', en: 'One sec' },
	'reg.fail': { ja: 'もう一度お願いします', zh: '請再試一次', en: 'Please try again' },
	'reg.take': { ja: '受け取る', zh: '收下', en: 'Take it' },

	// vending machine
	'vend.hot': { ja: 'あったか〜い', zh: '熱', en: 'HOT' },
	'vend.cold': { ja: 'つめた〜い', zh: '冰', en: 'COLD' },
	'vend.press': { ja: 'ボタンを押してください', zh: '請按下按鈕', en: 'Press a button' },
	'vend.thanks': { ja: 'ありがとうございます', zh: '謝謝惠顧', en: 'Thank you' },
	'vend.short': { ja: 'お金が足りません', zh: '錢不夠', en: 'Not enough cash' },
	'vend.fail': { ja: '調整中', zh: '暫停使用', en: 'Out of order' },
	'vend.money': { ja: '所持金', zh: '身上有', en: 'Cash' },
	'vend.close': { ja: 'やめておく', zh: '先不買', en: 'Never mind' },

	// magazine rack
	'mag.next': { ja: 'めくる', zh: '翻頁', en: 'Next' },
	'mag.prev': { ja: 'もどる', zh: '往回翻', en: 'Back' },
	'mag.close': { ja: '棚にもどす', zh: '放回架上', en: 'Put it back' },
	'mag.c1': { ja: 'ねこと月', zh: '貓與月', en: 'Cats & the Moon' },
	'mag.c1.line': { ja: '名前は、呼びやすいものを', zh: '名字，取好叫的就好', en: 'Names that are easy to call' },
	'mag.c2': { ja: '雨の手帖', zh: '雨天手帖', en: 'Rain Notes' },
	'mag.c2.line': { ja: '傘の似合う道、十二選', zh: '適合撐傘的十二條路', en: 'Twelve streets for an umbrella' },
	'mag.c3': { ja: '夜ふかし', zh: '熬夜', en: 'Up Late' },
	'mag.c3.line': { ja: '深夜に食べる、おいしいもの', zh: '深夜吃的好東西', en: 'Good things to eat at midnight' },

	// receipt
	'rc.branch': { ja: '雨町三丁目店', zh: '雨町三丁目店', en: 'Amemachi 3-chome' },
	'rc.title': { ja: '領収証', zh: '收據', en: 'RECEIPT' },
	'rc.reg': { ja: 'レジ01', zh: '櫃台01', en: 'REG 01' },
	'rc.staff': { ja: '責024', zh: '店員024', en: 'STAFF 024' },
	'rc.subtotal': { ja: '小計', zh: '小計', en: 'Subtotal' },
	'rc.total': { ja: '合計', zh: '合計', en: 'TOTAL' },
	'rc.tax': { ja: '内消費税等', zh: '內含稅額', en: 'Tax included' },
	'rc.rate': { ja: '{r}%対象', zh: '{r}% 稅率', en: '{r}% rate' },
	'rc.light': { ja: '※は軽減税率対象です', zh: '※為優惠稅率商品', en: '* reduced tax rate' },
	'rc.cash': { ja: 'お預り', zh: '收您', en: 'Cash' },
	'rc.change': { ja: 'お釣り', zh: '找零', en: 'Change' },
	'rc.time': { ja: '所要時間', zh: '花費時間', en: 'Time taken' },
	'rc.dist': { ja: '歩いた道', zh: '走過的路', en: 'Walked' },
	'rc.splash': { ja: '水たまり', zh: '踩過水窪', en: 'Puddles' },
	'rc.wet': { ja: '濡れ具合', zh: '淋濕程度', en: 'Soaked' },
	'rc.times': { ja: '{n}回', zh: '{n} 次', en: '{n}' },
	'rc.min': { ja: '{m}分{s}秒', zh: '{m} 分 {s} 秒', en: '{m}m {s}s' },
	'rc.note': { ja: '本日のひとこと', zh: '今天的一句話', en: 'A word for tonight' },
	'rc.stamps': { ja: 'スタンプカード', zh: '集點卡', en: 'Stamp card' },
	'rc.thanks': { ja: 'お買上げありがとうございました', zh: '謝謝光臨', en: 'Thanks for coming' },
	'rc.again': { ja: 'またのお越しをお待ちしております', zh: '歡迎再次光臨', en: 'Hope to see you again' },
	'rc.retry': { ja: 'もう一度、出かける', zh: '再出門一次', en: 'Head out again' },
	'rc.walk': { ja: 'このまま歩く', zh: '繼續散步', en: 'Keep walking' },
	'rc.share': { ja: 'レシートを残す', zh: '留下這張收據', en: 'Keep the receipt' },
	'rc.wd': { ja: '日月火水木金土', zh: '日一二三四五六', en: 'SunMonTueWedThuFriSat' },
	'rc.date': { ja: '{y}年{mo}月{d}日（{w}）', zh: '{y}年{mo}月{d}日（{w}）', en: '{w} {d}/{mo}/{y}' },

	// stamp card
	'st.title': { ja: 'スタンプカード', zh: '集點卡', en: 'Stamp card' },
	'st.lead': { ja: 'ひと晩に、ひとつずつ。', zh: '慢慢蓋，不急。', en: 'One night, one stamp at a time.' },
	'st.full': { ja: 'ぜんぶ、押せました。', zh: '全部蓋滿了。', en: 'You got every last one. Thank you.' },
	'st.close': { ja: 'しまう', zh: '收起來', en: 'Put it away' },

	// pause
	'pause.title': { ja: 'ひとやすみ', zh: '休息一下', en: 'Take a breather' },
	'pause.resume': { ja: 'つづける', zh: '繼續', en: 'Resume' },
	'pause.photo': { ja: '写真をとる', zh: '拍照', en: 'Photo mode' },
	'pause.restart': { ja: '最初から', zh: '重新開始', en: 'Start over' },
	'pause.exit': { ja: 'タイトルへもどる', zh: '回到標題畫面', en: 'Back to title' },
	'pause.sure': { ja: 'ここまでのおつかいは、消えてしまいます。', zh: '這一趟跑腿的進度會消失。', en: 'You\'ll lose your progress on this errand.' },
	'yes': { ja: 'はい', zh: '好', en: 'Yes' },
	'no': { ja: 'やめておく', zh: '先不要', en: 'No' },
	'pr.title': { ja: '写真プリント', zh: '相片列印', en: 'Photo print' },
	'pr.save': { ja: '保存する', zh: '儲存', en: 'Save' },
	'pr.hint': { ja: '保存できないときは、写真を長押し（右クリック）', zh: '存不了的話，請長按相片或按右鍵', en: 'Can\'t save? Long-press or right-click the photo' },
	'pr.close': { ja: 'とじる', zh: '關閉', en: 'Close' },
	'back': { ja: 'もどる', zh: '返回', en: 'Back' },

	// settings
	'set.title': { ja: '設定', zh: '設定', en: 'Settings' },
	'set.sound': { ja: '音', zh: '聲音', en: 'Sound' },
	'set.view': { ja: '画面', zh: '畫面', en: 'Picture' },
	'set.control': { ja: '操作', zh: '操作', en: 'Controls' },
	'set.lang': { ja: 'ことば', zh: '語言', en: 'Language' },
	'set.lang.jz': { ja: '日本語＋中文', zh: '日本語＋中文', en: '日本語＋中文' },
	'set.lang.ja': { ja: '日本語', zh: '日本語', en: '日本語' },
	'set.lang.zh': { ja: '中文', zh: '中文', en: '中文' },
	'set.lang.en': { ja: 'English', zh: 'English', en: 'English' },
	'set.master': { ja: '全体', zh: '整體音量', en: 'Master' },
	'set.music': { ja: '音楽', zh: '音樂', en: 'Music' },
	'set.sfx': { ja: '効果音', zh: '音效', en: 'Effects' },
	'set.quality': { ja: '画質', zh: '畫質', en: 'Quality' },
	'set.quality.auto': { ja: 'おまかせ', zh: '自動', en: 'Auto' },
	'set.quality.low': { ja: '軽い', zh: '低', en: 'Low' },
	'set.quality.mid': { ja: 'ふつう', zh: '中', en: 'Medium' },
	'set.quality.high': { ja: 'きれい', zh: '高', en: 'High' },
	'set.full': { ja: '全画面で見る', zh: '全螢幕', en: 'Full screen' },
	'set.sens': { ja: '見まわす速さ', zh: '視角靈敏度', en: 'Look speed' },
	'set.invertY': { ja: '上下を逆にする', zh: '上下反轉', en: 'Invert up and down' },
	'set.reduceMotion': { ja: '動きをひかえめに', zh: '減少動態效果', en: 'Reduce motion' },
	'set.reduceFlash': { ja: '光をひかえめに', zh: '減少閃光', en: 'Reduce flashes' },
	'set.hints': { ja: '操作の案内を出す', zh: '顯示操作提示', en: 'Show control hints' },
	'set.close': { ja: 'これでよし', zh: '這樣就好', en: 'Done' },

	// photo mode
	'ph.fov': { ja: '画角', zh: '視角', en: 'Angle' },
	'ph.dof': { ja: 'ボケ', zh: '景深', en: 'Blur' },
	'ph.exposure': { ja: '明るさ', zh: '亮度', en: 'Light' },
	'ph.roll': { ja: '傾き', zh: '傾斜', en: 'Tilt' },
	'ph.pose': { ja: 'ポーズ', zh: '姿勢', en: 'Pose' },
	'ph.hide': { ja: '表示を消す', zh: '隱藏介面', en: 'Hide controls' },
	'ph.shutter': { ja: 'シャッター', zh: '快門', en: 'Shutter' },
	'ph.exit': { ja: 'おわる', zh: '結束', en: 'Done' },

	// something went wrong
	'slow.note': { ja: '動きが重いときは、ブラウザの設定で\nハードウェアアクセラレーションをオンに', zh: '畫面不順時，請在瀏覽器設定裡打開「硬體加速」', en: 'Running slowly? Turn on hardware acceleration in the browser settings.' },
	'sound.note': { ja: '音が出ないときは、\n画面を一度クリック', zh: '沒有聲音的話，點一下畫面', en: 'No sound? Click the picture once.' },
	'fail.sign': { ja: '準備中', zh: '準備中', en: 'Be right back' },
	'fail.title': { ja: 'お店の明かりが、つきませんでした', zh: '店裡的燈沒有亮起來', en: 'The lights didn\'t come on' },
	'fail.text': { ja: 'ご迷惑をおかけして、申し訳ございません。', zh: '造成不便，非常抱歉。', en: 'Sorry for the trouble.' },
	'fail.retry': { ja: 'もう一度ためす', zh: '再試一次', en: 'Try again' }

};

const LANGS = { jz: [ 'ja', 'zh' ], ja: [ 'ja', null ], zh: [ 'zh', null ], en: [ 'en', null ] };

/** Language codes of [ primary, secondary ] text for the current setting. */
export function langs() {

	return LANGS[ settings.lang ] || LANGS.jz;

}

const put = ( s, vars ) => vars ? s.replace( /\{(\w+)\}/g, ( m, k ) => k in vars ? String( vars[ k ] ) : m ) : s;

/** Fill the {placeholders} of a { ja, zh, en } text and keep all three languages. */
export function fill( o, vars ) {

	const out = {};
	for ( const k of [ 'ja', 'zh', 'en' ] ) if ( o[ k ] !== undefined ) out[ k ] = put( String( o[ k ] ), vars );
	return out;

}

/** { ja, zh, en } → [ primary, secondary | null ]. A plain string is shown as it is, in every language. */
export function tri( o, vars ) {

	if ( o === null || o === undefined ) return [ '', null ];
	if ( typeof o !== 'object' ) return [ put( String( o ), vars ), null ];
	const [ a, b ] = langs();
	const first = o[ a ] ?? o.ja ?? o.zh ?? o.en ?? '';
	const second = b ? o[ b ] : null;
	// the two languages often share a word (設定, 合計): printing it twice would look like a mistake
	return [ put( String( first ), vars ), second && second !== first ? put( String( second ), vars ) : null ];

}

export function entry( key ) {

	return STRINGS[ key ];

}

/** UI string in the primary language. */
export function t( key, vars ) {

	return STRINGS[ key ] ? tri( STRINGS[ key ], vars )[ 0 ] : key;

}

export const yen = n => '¥' + Math.round( Number( n ) || 0 ).toLocaleString( 'en-US' );

// ---------------------------------------------------------------- line breaking

// CJK text may break between any two characters, which leaves torn words and single characters on the last line.
// Splitting into phrases and only allowing breaks between them fixes both, in every browser that has Intl.Segmenter.

let segmenters = null;

try {

	segmenters = { ja: new Intl.Segmenter( 'ja', { granularity: 'word' } ), zh: new Intl.Segmenter( 'zh-Hant', { granularity: 'word' } ) };

} catch ( e ) { /* older browsers wrap per character */ }

const CLOSES = /^[、。，．・：；？！?!,.」』）)】〉》”’…‥ー〜～々ぁぃぅぇぉっゃゅょァィゥェォッャュョ%％円圓\s　]+$/;
const OPENS = /[「『（(【〈《“‘]$/;
const PAUSES = /[、。，？！…\s　]$/;
const KANA = /^[ぁ-ゖー]{1,4}$/;
const NOUNISH = /[㐀-鿿ァ-ヺー0-9０-９]$/;
const NOUNISH_START = /^[㐀-鿿ァ-ヺ]/;
const PARTICLE = /^[的了嗎吧喔欸啊呢啦著過得地們裡上下]$/;

export function phrases( text, lang ) {

	if ( ! segmenters || ! segmenters[ lang ] ) return [ text ];
	const out = [];

	for ( const { segment: s } of segmenters[ lang ].segment( text ) ) {

		const last = out.length - 1;
		const p = out[ last ];
		let join = false;

		if ( p !== undefined && ! p.endsWith( '\n' ) && s !== '\n' ) {

			if ( CLOSES.test( s ) || OPENS.test( p ) ) join = true;
			else if ( PAUSES.test( p ) ) join = false;
			else if ( lang === 'ja' ) join = KANA.test( s ) || ( NOUNISH.test( p ) && NOUNISH_START.test( s ) && p.length + s.length <= 8 );
			else join = PARTICLE.test( s ) || p.length === 1;

		}

		if ( join ) out[ last ] += s;
		else out.push( s );

	}

	return out;

}
