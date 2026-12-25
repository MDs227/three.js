// All story text. ja = Japanese, zh = Traditional Chinese (Taiwan), en = English.
// Tone: short, dry, warm. Nobody explains their feelings.

export const WHO = {
	mio: { ja: '澪', zh: '澪', en: 'Mio' },
	minato: { ja: '湊', zh: '湊', en: 'Minato' },
	clerk: { ja: '店員', zh: '店員', en: 'Clerk' },
	cat: { ja: 'ねこ', zh: '貓', en: 'Cat' }
};

export const ITEMS = {
	onigiri: { price: 150, label: { ja: '鮭おにぎり', zh: '鮭魚飯糰', en: 'Salmon rice ball' } },
	tea: { price: 138, label: { ja: '緑茶 500ml', zh: '綠茶 500ml', en: 'Green tea 500 ml' } },
	pudding: { price: 198, label: { ja: 'とろけるプリン', zh: '入口即化布丁', en: 'Melty pudding' } },
	catfood: { price: 158, optional: true, label: { ja: 'ねこ缶（まぐろ）', zh: '貓罐頭（鮪魚）', en: 'Cat food (tuna)' } },
	nikuman: { price: 180, optional: true, label: { ja: '肉まん', zh: '肉包', en: 'Steamed pork bun' } }
};

export const START_MONEY = 320;

export const PHONE = {
	opening: {
		from: WHO.minato, time: '23:41',
		messages: [
			{ me: false, text: { ja: '姉ちゃん、まだ起きてる？', zh: '姊，妳還沒睡吧？', en: 'Sis, you still up?' } },
			{ me: false, text: { ja: 'お茶と、おにぎり（鮭！）と、プリン', zh: '想要綠茶、飯糰（要鮭魚！）跟布丁', en: 'Green tea, a rice ball (salmon!) and a pudding' } },
			{ me: true, text: { ja: '外、どしゃぶりなんだけど', zh: '外面在下大雨欸', en: 'It is pouring outside.' } },
			{ me: false, text: { ja: 'プリンはとろけるやつで', zh: '布丁要入口即化的那種', en: 'The pudding has to be the melty kind.' } },
			{ me: true, text: { ja: '……はいはい', zh: '……好啦好啦', en: '...Fine, fine.' } }
		]
	},
	late: {
		from: WHO.minato, time: '0:06',
		messages: [
			{ me: false, text: { ja: 'まだ？', zh: '還沒好喔？', en: 'Still out?' } },
			{ me: false, text: { ja: '傘、ちゃんとさしてる？', zh: '傘有好好撐著吧？', en: 'You are using the umbrella, right?' } }
		]
	}
};

export const OBJECTIVES = {
	go: { ja: '通りの向こう、ツキマートへ', zh: '到對街的ツキマート', en: 'Cross over to Tsuki Mart' },
	shop: { ja: 'メモの三つをそろえる', zh: '找齊清單上的三樣東西', en: 'Find the three things on the list' },
	money: { ja: '三百二十円しかない。ATMへ', zh: '身上只有 320 圓，先去 ATM', en: 'Only 320 yen. Use the ATM' },
	pay: { ja: 'レジでお会計', zh: '到櫃台結帳', en: 'Pay at the register' },
	out: { ja: '家に帰ろう', zh: '回家吧', en: 'Time to go home' },
	cat: { ja: '自販機のそばで、声がする', zh: '自動販賣機旁邊，有聲音', en: 'Something calls by the vending machines' },
	home: { ja: '横断歩道を渡って、家へ', zh: '過斑馬線，回家', en: 'Over the crossing, and home' },
	run: { ja: '走って帰ろう', zh: '跑回家吧', en: 'Run home' }
};

export const CLERK = {
	welcome: { ja: 'いらっしゃいませ。……雨、ひどいですね', zh: '歡迎光臨。……雨好大喔', en: 'Welcome in. ...Some rain, huh.' },
	browse: { ja: 'ごゆっくりどうぞ', zh: '慢慢看，不急', en: 'Take your time.' },
	missing: { ja: 'メモ、まだ残ってるみたいですよ', zh: '清單好像還有東西沒拿喔', en: 'Looks like the list is not finished yet.' },
	short: { ja: '{total}円になります。……ATMなら、入口の右手に', zh: '一共 {total} 圓。……ATM 在入口右手邊', en: 'That is {total} yen. ...The ATM is just right of the door.' },
	nikuman: { ja: '肉まん、最後の一個なんです。いかがですか', zh: '肉包剩最後一顆了，要帶走嗎？', en: 'That is the last pork bun. Want it?' },
	thanks: { ja: 'ありがとうございます。外、猫がいたら、驚かせないでやってください', zh: '謝謝光臨。外面要是看到貓，別嚇到牠喔', en: 'Thank you. If there is a cat outside, go easy on it.' },
	again: { ja: 'またお越しください', zh: '歡迎再來', en: 'See you again.' },
	wet: { ja: 'タオル、使います？　……あ、大丈夫ですか', zh: '要毛巾嗎？……啊，沒關係嗎', en: 'Need a towel? ...Oh. You are all right?' }
};

export const CAT = {
	call: { ja: '……にゃ', zh: '……喵', en: '...Mew.' },
	meet: { ja: '濡れてる。……雨やどり？', zh: '都濕了。……在躲雨嗎？', en: 'You are soaked. ...Waiting it out?' },
	again: { ja: 'まだいた', zh: '還在啊', en: 'Still here.' },
	petted: { ja: 'つめたい。……ちいさい', zh: '好冰。……好小一隻', en: 'Cold. ...So small.' },
	hungry: { ja: 'おなか、すいてるよね', zh: '肚子餓了吧', en: 'You must be hungry.' },
	feed: { ja: 'いっぱい食べな', zh: '多吃一點', en: 'Eat up.' },
	stay: { ja: '……家、ないの？', zh: '……你沒有家嗎？', en: '...No home to go to?' },
	give: { ja: '返さなくて、いいからね', zh: '不用還，沒關係', en: 'You do not have to return it.' },
	choices: {
		pet: { label: { ja: 'なでる', zh: '摸摸牠', en: 'Pet it' } },
		feed: { label: { ja: 'ねこ缶をあける', zh: '開貓罐頭', en: 'Open the cat food' } },
		leave: { label: { ja: 'そっとしておく', zh: '不打擾牠', en: 'Let it be' } },
		umbrella: { label: { ja: '傘を置いていく', zh: '把傘留給牠', en: 'Leave the umbrella' }, hint: { ja: '走って帰ればいい', zh: '跑回去就好', en: 'I can run' } },
		together: { label: { ja: 'いっしょに帰る', zh: '一起回家', en: 'Take it home' }, hint: { ja: '傘を、すこし傾けて', zh: '把傘斜過去一點', en: 'Tilt the umbrella a little' } },
		later: { label: { ja: 'また明日', zh: '明天見', en: 'See you tomorrow' } }
	}
};

export const BARKS = {
	noUmbrella: { ja: 'つめた……', zh: '好冰……', en: 'Cold...' },
	puddle: { ja: 'あ、靴', zh: '啊，鞋子', en: 'Ah. My shoes.' },
	runHome: { ja: 'つめたい。……あはは', zh: '好冰。……哈哈', en: 'So cold. ...Ha.' },
	easing: { ja: '雨、弱くなってきた', zh: '雨變小了', en: 'It is letting up.' },
	taxi: { ja: 'わっ', zh: '哇', en: 'Whoa' },
	have: { ja: 'もう持ってる', zh: '已經拿了', en: 'Got it already' },
	cocoa: { ja: '……あったかい', zh: '……好溫暖', en: '...Warm.' }
};

// flavour text for looking at things
export const LOOK = {
	umbrella_stand: { ja: '持ち主の来ない傘が、三本', zh: '三把沒人來拿的傘', en: 'Three umbrellas nobody came back for' },
	copier: { ja: '「用紙がありません」。夜中のコピー機は正直だ', zh: '「缺紙」。半夜的影印機很誠實', en: '"Out of paper." Copiers are honest at midnight' },
	oden: { ja: 'だしの匂い。反則だと思う', zh: '高湯的香味。根本犯規', en: 'The smell of broth. That is cheating' },
	hotsnack: { ja: 'からあげ棒、残り二本', zh: '炸雞串，剩兩支', en: 'Two fried chicken skewers left' },
	coffee: { ja: 'コーヒーは、眠れなくなるから', zh: '咖啡就算了，會睡不著', en: 'Not coffee. I would never sleep' },
	toilet: { ja: '使用中', zh: '使用中', en: 'Occupied' },
	bikes: { ja: 'サドルにビニール袋。えらい', zh: '坐墊有套塑膠袋。很聰明', en: 'A plastic bag over the saddle. Smart' },
	phonebooth: { ja: '十円玉、まだ使えるんだ', zh: '十圓硬幣還能用啊', en: 'It still takes ten-yen coins' },
	shelf: { ja: '新商品は、だいたい栗', zh: '新商品，大概都是栗子口味', en: 'Everything new is chestnut' }
};

export const VENDING = {
	white: [
		{ id: 'water', price: 130, label: { ja: '月の水', zh: '月之水', en: 'Moon Water' } },
		{ id: 'cocoa', price: 130, hot: true, label: { ja: '月のココア', zh: '月之可可', en: 'Moon Cocoa' } },
		{ id: 'corn', price: 160, hot: true, label: { ja: 'コーンポタージュ', zh: '玉米濃湯', en: 'Corn Potage' } }
	],
	red: [
		{ id: 'coldbrew', price: 160, label: { ja: 'よる珈琲', zh: '夜咖啡', en: 'Night Coffee' } },
		{ id: 'latte', price: 130, hot: true, label: { ja: 'カフェラテ', zh: '拿鐵', en: 'Caffè Latte' } },
		{ id: 'cocoa', price: 130, hot: true, label: { ja: 'ミルクココア', zh: '牛奶可可', en: 'Milk Cocoa' } }
	]
};

export const MAGAZINE = {
	title: { ja: '立ち読み', zh: '站著翻一下', en: 'Browsing' },
	text: [ // one line per page
		{ ja: '『ねこと月』。特集は「はじめての、名まえ」', zh: '《貓與月》。專題是「第一個名字」', en: 'Cats & the Moon. Feature: "A First Name"' },
		{ ja: '七十二ページ。「名前は、呼びやすいものを」', zh: '第 72 頁。「名字，取好叫的就好」', en: 'Page 72. "Pick a name that is easy to call out."' },
		{ ja: '『よるあるき』。「雨あがりの、路地へ」', zh: '《夜裡散步》。「雨停之後，走進巷子」', en: 'Night Walks. "Into the lanes, after the rain"' },
		{ ja: '『ひと駅』。「一両だけの、朝」', zh: '《一站》。「只有一節車廂的早晨」', en: 'One Stop. "A morning with a single car"' },
		{ ja: '『音の時間』。「針をおとす、その前に」', zh: '《聲音的時間》。「放下唱針之前」', en: 'Hours of Sound. "Before the needle drops"' }
	]
};

export const ENDINGS = {
	plain: {
		title: { ja: 'おつかい、おしまい', zh: '跑腿，完成', en: 'Errand Done' },
		text: { ja: 'プリンは、ちゃんととろけた。\n湊は二口で食べた。', zh: '布丁真的入口即化。\n湊兩口就吃完了。', en: 'The pudding did melt.\nMinato finished it in two bites.' },
		note: { ja: '猫の声が、すこし気になる', zh: '有點在意那聲貓叫', en: 'That mew is still on my mind' }
	},
	umbrella: {
		title: { ja: '雨やどり', zh: '躲雨', en: 'Shelter' },
		text: { ja: 'ずぶぬれで帰ったら、湊に笑われた。\n次の朝、傘は傘立てに戻っていた。\n柄に、小さな足あとをつけて。', zh: '渾身濕透回到家，被湊笑了。\n隔天早上，傘回到了傘架上。\n握把上，有小小的腳印。', en: 'I came home drenched. Minato laughed.\nBy morning the umbrella was back in the stand,\na small paw print on its handle.' },
		note: { ja: '傘は、また買えばいい', zh: '傘再買就有了', en: 'I can always buy another umbrella' }
	},
	together: {
		title: { ja: 'ふたりぶんの傘', zh: '兩人份的傘', en: 'An Umbrella for Two' },
		text: { ja: '傘を、猫のほうへすこし傾けた。\n名前は、湊が決めた。\n「プリン」。', zh: '傘往貓那邊斜了一點。\n名字是湊取的。\n「布丁」。', en: 'I tilted the umbrella toward the cat.\nMinato chose the name.\n"Pudding."' },
		note: { ja: '右肩だけ、濡れた', zh: '只有右肩濕了', en: 'Only my right shoulder got wet' }
	}
};

// stamp card: ten things a night can hold
export const STAMPS = [
	{ id: 'errand', label: { ja: 'おつかい', zh: '跑腿', en: 'Errand' }, how: { ja: '三つ買って、家に帰る', zh: '買齊三樣回家', en: 'Buy all three and get home' } },
	{ id: 'pet', label: { ja: 'なでた', zh: '摸到了', en: 'Petted' }, how: { ja: '猫をなでる', zh: '摸摸貓', en: 'Pet the cat' } },
	{ id: 'feed', label: { ja: 'ねこ缶', zh: '貓罐頭', en: 'Supper' }, how: { ja: 'ねこ缶をあげる', zh: '餵貓吃罐頭', en: 'Feed the cat' } },
	{ id: 'umbrella', label: { ja: '雨やどり', zh: '躲雨', en: 'Shelter' }, how: { ja: '傘を置いていく', zh: '把傘留下來', en: 'Leave the umbrella behind' } },
	{ id: 'together', label: { ja: 'ふたり', zh: '兩人份', en: 'For Two' }, how: { ja: '猫といっしょに帰る', zh: '跟貓一起回家', en: 'Take the cat home' } },
	{ id: 'nikuman', label: { ja: '肉まん', zh: '肉包', en: 'Pork Bun' }, how: { ja: '最後の一個を買う', zh: '買下最後一顆', en: 'Buy the last one' } },
	{ id: 'puddle', label: { ja: '水たまり', zh: '踩水', en: 'Puddles' }, how: { ja: '水たまりを二十回ふむ', zh: '踩水窪二十次', en: 'Splash through twenty puddles' } },
	{ id: 'hot', label: { ja: 'あったか〜い', zh: '熱飲', en: 'Hot Drink' }, how: { ja: '自販機であたたかいものを', zh: '在販賣機買熱飲', en: 'Something hot from the machine' } },
	{ id: 'read', label: { ja: '立ち読み', zh: '翻雜誌', en: 'Browser' }, how: { ja: '雑誌を立ち読みする', zh: '站著翻雜誌', en: 'Read at the magazine rack' } },
	{ id: 'dry', label: { ja: '濡れなかった', zh: '滴水不沾', en: 'Bone Dry' }, how: { ja: 'ほとんど濡れずに帰る', zh: '幾乎沒淋濕就回到家', en: 'Get home almost dry' } }
];

// what the prompt says next to a thing
export const PROMPT = {
	register: { label: { ja: 'レジ', zh: '櫃台', en: 'Register' }, sub: { ja: 'お会計', zh: '結帳', en: 'Pay' } },
	atm: { label: { ja: 'ATM', zh: 'ATM', en: 'ATM' }, sub: { ja: 'お引き出し', zh: '領錢', en: 'Withdraw' } },
	vending_white: { label: { ja: '自動販売機', zh: '自動販賣機', en: 'Vending machine' }, sub: { ja: 'ツキドリンク', zh: 'ツキドリンク', en: 'Tsuki Drink' } },
	vending_red: { label: { ja: '自動販売機', zh: '自動販賣機', en: 'Vending machine' }, sub: { ja: 'よる珈琲', zh: '夜咖啡', en: 'Night Coffee' } },
	magazine: { label: { ja: '雑誌', zh: '雜誌', en: 'Magazines' }, sub: { ja: '立ち読み', zh: '站著翻一下', en: 'Browse' } },
	cat: { label: { ja: 'ねこ', zh: '貓', en: 'Cat' }, sub: { ja: 'しゃがむ', zh: '蹲下來', en: 'Crouch down' } },
	umbrella_stand: { label: { ja: '傘立て', zh: '傘架', en: 'Umbrella stand' }, sub: { ja: 'みる', zh: '看看', en: 'Look' } },
	bikes: { label: { ja: '自転車', zh: '腳踏車', en: 'Bicycles' }, sub: { ja: 'みる', zh: '看看', en: 'Look' } },
	copier: { label: { ja: 'コピー機', zh: '影印機', en: 'Copier' }, sub: { ja: 'みる', zh: '看看', en: 'Look' } },
	coffee: { label: { ja: 'コーヒーマシン', zh: '咖啡機', en: 'Coffee machine' }, sub: { ja: 'みる', zh: '看看', en: 'Look' } },
	hotsnack: { label: { ja: 'ホットスナック', zh: '熱食櫃', en: 'Hot snacks' }, sub: { ja: 'みる', zh: '看看', en: 'Look' } },
	oden: { label: { ja: 'おでん', zh: '關東煮', en: 'Oden' }, sub: { ja: 'のぞく', zh: '瞧一眼', en: 'Peek' } },
	toilet: { label: { ja: 'お手洗い', zh: '洗手間', en: 'Toilet' }, sub: { ja: 'ノックする', zh: '敲門', en: 'Knock' } }
};

