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
			{ me: true, text: { ja: '外、どしゃぶりなんだけど', zh: '外面在下大雨欸', en: 'It\'s pouring out there.' } },
			{ me: false, text: { ja: 'プリンはとろけるやつで', zh: '布丁要入口即化的那種', en: 'And the pudding\'s gotta be the melty kind.' } },
			{ me: true, text: { ja: '……はいはい', zh: '……好啦好啦', en: '...Fine, fine.' } }
		]
	},
	late: {
		from: WHO.minato, time: '0:06',
		messages: [
			{ me: false, text: { ja: 'まだ？', zh: '還沒好喔？', en: 'You\'re still out?' } },
			{ me: false, text: { ja: '傘、ちゃんとさしてる？', zh: '傘有好好撐著吧？', en: 'You\'re using the umbrella, right?' } }
		]
	}
};

export const OBJECTIVES = {
	go: { ja: '通りの向こう、ツキマートへ', zh: '到對街的超商', en: 'Cross over to Tsuki Mart' },
	shop: { ja: '緑茶・プリン・鮭おにぎりをそろえる', zh: '找齊綠茶、布丁和鮭魚飯糰', en: 'Find green tea, pudding and a salmon rice ball' },
	money: { ja: '三百二十円しかない。ATMへ', zh: '身上只有 320 圓，先去 ATM', en: 'Only ¥320. Hit the ATM' },
	pay: { ja: 'レジでお会計', zh: '到櫃台結帳', en: 'Pay at the register' },
	out: { ja: '家に帰ろう', zh: '回家吧', en: 'Time to go home' },
	cat: { ja: '自販機のそばで、声がする', zh: '自動販賣機那邊，傳來聲音', en: 'You hear something by the vending machines' },
	home: { ja: '横断歩道を渡って、家へ', zh: '過斑馬線，回家', en: 'Over the crossing, and home' },
	run: { ja: '走って帰ろう', zh: '跑回家吧', en: 'Run home' },
	free: { ja: '雨の町を、もうすこし', zh: '在雨中的小鎮，再走一會兒', en: 'Stay out in the rain a little longer' }
};

// what the marker on the way is pointing at
export const PLACES = {
	mart: { ja: 'ツキマート', zh: '超商', en: 'Tsuki Mart' },
	atm: { ja: 'ATM', zh: 'ATM', en: 'ATM' },
	register: { ja: 'レジ', zh: '櫃台', en: 'Register' },
	exit: { ja: '出口', zh: '出口', en: 'Exit' },
	vending: { ja: '自動販売機', zh: '自動販賣機', en: 'Vending machine' },
	home: { ja: '家', zh: '家', en: 'Home' }
};

export const CLERK = {
	welcome: { ja: 'いらっしゃいませ。……雨、ひどいですね', zh: '歡迎光臨。……雨好大喔', en: 'Welcome in. ...Really coming down, huh?' },
	browse: { ja: 'ごゆっくりどうぞ', zh: '慢慢看，不急', en: 'Take your time.' },
	missing: { ja: 'メモ、まだ残ってるみたいですよ', zh: '清單好像還有東西沒拿喔', en: 'Looks like you\'ve still got stuff on your list.' },
	short: { ja: '{total}円になります。……ATMなら、右手の窓ぎわに', zh: '一共 {total} 圓。……ATM 就在您右手邊的窗邊', en: 'That\'ll be {total} yen. ...The ATM is on your right, by the window.' },
	nikuman: { ja: '肉まん、最後の一個なんです。いかがですか', zh: '肉包剩最後一顆了，要帶走嗎？', en: 'That\'s the last pork bun. Want it?' },
	thanks: { ja: 'ありがとうございます。外、猫がいたら、驚かせないでやってください', zh: '謝謝光臨。外面要是看到貓，別嚇到牠喔', en: 'Thanks. If there\'s a cat outside, don\'t startle it, okay?' },
	again: { ja: 'またお越しください', zh: '歡迎再來', en: 'Come again.' },
	wet: { ja: 'タオル、使います？　……あ、大丈夫ですか', zh: '要毛巾嗎？……啊，不用嗎？', en: 'Need a towel? ...Oh. You\'re okay?' }
};

export const CAT = {
	call: { ja: '……にゃ', zh: '……喵', en: '...Mew.' },
	meet: { ja: '濡れてる。……雨やどり？', zh: '都濕了。……在躲雨嗎？', en: 'You\'re soaked. ...Waiting out the rain?' },
	again: { ja: 'まだいた', zh: '還在啊', en: 'You\'re still here.' },
	petted: { ja: 'つめたい。……ちいさい', zh: '好冰。……好小一隻', en: 'You\'re cold. ...And so small.' },
	hungry: { ja: 'おなか、すいてるよね', zh: '肚子餓了吧', en: 'You\'re hungry, aren\'t you?' },
	feed: { ja: 'いっぱい食べな', zh: '多吃一點', en: 'Eat up.' },
	stay: { ja: '……家、ないの？', zh: '……你沒有家嗎？', en: '...Don\'t you have a home?' },
	give: { ja: '返さなくて、いいからね', zh: '不用還，沒關係', en: 'You don\'t have to give it back.' },
	choices: {
		pet: { label: { ja: 'なでる', zh: '摸摸牠', en: 'Pet it' } },
		feed: { label: { ja: 'ねこ缶をあける', zh: '開貓罐頭', en: 'Open the cat food' } },
		leave: { label: { ja: 'そっとしておく', zh: '不打擾牠', en: 'Let it be' } },
		umbrella: { label: { ja: '傘を置いていく', zh: '把傘留給牠', en: 'Leave the umbrella' }, hint: { ja: '走って帰ればいい', zh: '用跑的回家就好', en: 'I can just run home' } },
		together: { label: { ja: 'いっしょに帰る', zh: '一起回家', en: 'Take it home' }, hint: { ja: '傘を、すこし傾けて', zh: '傘往牠那邊斜一點', en: 'Tilt the umbrella a little' } },
		later: { label: { ja: 'また明日', zh: '明天見', en: 'See you tomorrow' } }
	}
};

export const BARKS = {
	noUmbrella: { ja: 'つめた……', zh: '好冰……', en: 'So cold...' },
	puddle: { ja: 'あ、靴', zh: '啊，鞋子', en: 'Ugh, my shoes.' },
	runHome: { ja: 'つめたい。……あはは', zh: '好冰。……哈哈', en: 'It\'s freezing. ...Ha ha.' },
	easing: { ja: '雨、弱くなってきた', zh: '雨變小了', en: 'It\'s letting up.' },
	taxi: { ja: 'わっ', zh: '哇', en: 'Whoa!' },
	have: { ja: 'もう持ってる', zh: '已經拿了', en: 'Already got one.' },
	cocoa: { ja: '……あったかい', zh: '……好溫暖', en: '...So warm.' }
};

// flavour text for looking at things
export const LOOK = {
	umbrella_stand: { ja: '持ち主の来ない傘が、三本', zh: '三把沒人來拿的傘', en: 'Three umbrellas nobody ever came back for' },
	copier: { ja: '「用紙がありません」。夜中のコピー機は正直だ', zh: '「缺紙」。半夜的影印機很誠實', en: '"Out of paper." Copiers don\'t lie at midnight' },
	oden: { ja: 'だしの匂い。反則だと思う', zh: '高湯的香味。根本犯規', en: 'That broth smells amazing. No fair' },
	hotsnack: { ja: '揚げたて。……がまん', zh: '剛炸好。……忍住', en: 'Fresh from the fryer. ...No.' },
	coffee: { ja: 'コーヒーは、眠れなくなるから', zh: '咖啡就算了，會睡不著', en: 'No coffee. I\'d never get to sleep' },
	toilet: { ja: '使用中', zh: '使用中', en: 'Occupied' },
	bikes: { ja: 'サドル、びしょぬれ', zh: '坐墊都濕透了', en: 'The saddles are soaked.' },
	phonebooth: { ja: '十円玉、まだ使えるんだ', zh: '十圓硬幣還能用啊', en: 'So these still take ten-yen coins' },
	shelf: { ja: '新商品は、だいたい栗', zh: '新商品，大概都是栗子口味', en: 'The new stuff\'s pretty much all chestnut' }
};

export const VENDING = {
	white: [
		{ id: 'water', look: 'water', price: 130, label: { ja: '月の水', zh: '月之水', en: 'Moon Water' } },
		{ id: 'cocoa', look: 'can_cocoa', price: 130, hot: true, label: { ja: '月のココア', zh: '月之可可', en: 'Moon Cocoa' } },
		{ id: 'corn', look: 'can_corn', price: 160, hot: true, label: { ja: 'コーンポタージュ', zh: '玉米濃湯', en: 'Corn Potage' } }
	],
	red: [
		{ id: 'coldbrew', look: 'coldbrew', price: 160, label: { ja: 'よる珈琲', zh: '夜咖啡', en: 'Night Coffee' } },
		{ id: 'latte', look: 'can_aulait', price: 130, hot: true, label: { ja: 'カフェラテ', zh: '拿鐵', en: 'Caffè Latte' } },
		{ id: 'cocoa', look: 'can_cocoa', price: 130, hot: true, label: { ja: 'ミルクココア', zh: '牛奶可可', en: 'Milk Cocoa' } }
	]
};

export const MAGAZINE = {
	title: { ja: '立ち読み', zh: '站著翻一下', en: 'Browsing' },
	text: [ // one line per page
		{ ja: '『ねこと月』。特集は「はじめての、名まえ」', zh: '《貓與月》。專題是「第一個名字」', en: 'Cats & the Moon. Feature: "A First Name"' },
		{ ja: '七十二ページ。「名前は、呼びやすいものを」', zh: '第 72 頁。「名字，取好叫的就好」', en: 'Page 72. "Pick a name that\'s easy to call."' },
		{ ja: '『よるあるき』。「雨あがりの、路地へ」', zh: '《夜裡散步》。「雨停之後，走進巷子」', en: 'Night Walks. "Into the lanes, after the rain"' },
		{ ja: '『ひと駅』。「一両だけの、朝」', zh: '《一站》。「只有一節車廂的早晨」', en: 'One Stop. "A one-car morning"' },
		{ ja: '『音の時間』。「針をおとす、その前に」', zh: '《聲音的時間》。「放下唱針之前」', en: 'Hours of Sound. "Before the needle drops"' }
	]
};

export const ENDINGS = {
	plain: {
		title: { ja: 'おつかい、おしまい', zh: '跑腿完成', en: 'Errand Done' },
		text: { ja: 'プリンは、ちゃんととろけた。\n湊は二口で食べた。', zh: '布丁真的入口即化。\n弟弟兩口就吃完了。', en: 'The pudding really did melt.\nMinato finished it in two bites.' },
		note: { ja: '猫の声が、すこし気になる', zh: '有點在意那聲貓叫', en: 'I keep thinking about that mew' }
	},
	umbrella: {
		title: { ja: '雨やどり', zh: '躲雨', en: 'Shelter' },
		text: { ja: 'ずぶぬれで帰ったら、湊に笑われた。\n次の朝、傘は傘立てに戻っていた。\n柄に、小さな足あとをつけて。', zh: '渾身濕透回到家，被弟弟笑了。\n隔天早上，傘回到了傘架上。\n握把上，有小小的腳印。', en: 'I got home drenched. Minato laughed at me.\nBy morning, the umbrella was back in the stand\nwith a little paw print on the handle.' },
		note: { ja: '傘は、また買えばいい', zh: '傘再買就有了', en: 'I can always get another umbrella' }
	},
	together: {
		title: { ja: 'ふたりぶんの傘', zh: '兩人份的傘', en: 'An Umbrella for Two' },
		text: { ja: '傘を、猫のほうへすこし傾けた。\n名前は、湊が決めた。\n「プリン」。', zh: '傘往貓那邊斜了一點。\n名字是弟弟取的。\n「布丁」。', en: 'I tilted the umbrella toward the cat.\nMinato picked the name.\n"Pudding."' },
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
	{ id: 'hot', label: { ja: 'あったか〜い', zh: '熱飲', en: 'Hot Drink' }, how: { ja: '自販機であたたかいものを', zh: '在販賣機買熱飲', en: 'Get something hot from a machine' } },
	{ id: 'read', label: { ja: '立ち読み', zh: '翻雜誌', en: 'Just Browsing' }, how: { ja: '雑誌を立ち読みする', zh: '站著翻雜誌', en: 'Flip through a magazine' } },
	{ id: 'dry', label: { ja: '濡れなかった', zh: '滴水不沾', en: 'Bone Dry' }, how: { ja: 'ほとんど濡れずに帰る', zh: '幾乎沒淋濕就回到家', en: 'Get home barely wet' } }
];

// what the prompt says next to a thing
// sub: the verb on the tag; act: its short form for the round button on a phone
const LOOK_AT = { sub: { ja: 'みる', zh: '看看', en: 'Check' }, act: { ja: 'みる', zh: '看看', en: 'Check' } };
const BUY_DRINK = { sub: { ja: '飲みものを買う', zh: '買飲料', en: 'Buy a drink' }, act: { ja: '買う', zh: '購買', en: 'Buy' } };

export const PROMPT = {
	take: { sub: { ja: '取る', zh: '拿取', en: 'Take' }, act: { ja: '取る', zh: '拿取', en: 'Take' } },
	register: { label: { ja: 'レジ', zh: '櫃台', en: 'Register' }, sub: { ja: 'お会計', zh: '結帳', en: 'Pay' }, act: { ja: 'お会計', zh: '結帳', en: 'Pay' } },
	atm: { label: { ja: 'ATM', zh: 'ATM', en: 'ATM' }, sub: { ja: 'お引き出し', zh: '領錢', en: 'Withdraw' }, act: { ja: '引き出す', zh: '領錢', en: 'Withdraw' } },
	vending_white: { label: { ja: '自動販売機', zh: '自動販賣機', en: 'Vending machine' }, ...BUY_DRINK },
	vending_red: { label: { ja: '自動販売機', zh: '自動販賣機', en: 'Vending machine' }, ...BUY_DRINK },
	magazine: { label: { ja: '雑誌', zh: '雜誌', en: 'Magazines' }, sub: { ja: '立ち読み', zh: '站著翻一下', en: 'Browse' }, act: { ja: '立ち読み', zh: '翻雜誌', en: 'Browse' } },
	cat: { label: { ja: 'ねこ', zh: '貓', en: 'Cat' }, sub: { ja: 'しゃがむ', zh: '蹲下來', en: 'Crouch down' }, act: { ja: 'しゃがむ', zh: '蹲下', en: 'Crouch' } },
	umbrella_stand: { label: { ja: '傘立て', zh: '傘架', en: 'Umbrella stand' }, ...LOOK_AT },
	bikes: { label: { ja: '自転車', zh: '腳踏車', en: 'Bicycles' }, ...LOOK_AT },
	copier: { label: { ja: 'コピー機', zh: '影印機', en: 'Copier' }, ...LOOK_AT },
	coffee: { label: { ja: 'コーヒーマシン', zh: '咖啡機', en: 'Coffee machine' }, ...LOOK_AT },
	hotsnack: { label: { ja: 'ホットスナック', zh: '熱食櫃', en: 'Hot snacks' }, ...LOOK_AT },
	oden: { label: { ja: 'おでん', zh: '關東煮', en: 'Oden' }, sub: { ja: 'のぞく', zh: '瞧一眼', en: 'Peek' }, act: { ja: 'のぞく', zh: '瞧瞧', en: 'Peek' } },
	toilet: { label: { ja: 'お手洗い', zh: '洗手間', en: 'Toilet' }, sub: { ja: 'ノックする', zh: '敲門', en: 'Knock' }, act: { ja: 'ノック', zh: '敲門', en: 'Knock' } }
};

