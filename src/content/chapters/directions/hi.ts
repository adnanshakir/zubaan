import type { ChapterTranslation } from '../authoring.js';

export const directionsChapterHi: ChapterTranslation = {
  lang: 'hi',
  chapter: {
    title: 'रास्ता पूछना',
    canDo: 'मैं पास की किसी जगह का रास्ता पूछने और समझने में सक्षम हूँ।',
    lessons: {
      '1': {
        title: 'पहचानें',
      },
      '2': {
        title: 'वाक्य बनाएँ',
      },
      '3': {
        title: 'बोलें',
      },
      '4': {
        title: 'चुनौती',
      },
    },
    closingLine: 'कोई बात नहीं, रवि। अपना ख़याल रखिए!',
    turns: {
      t1: {
        ai: 'नमस्ते! लगता है आपको रास्ता नहीं मिल रहा है। क्या आपको मदद चाहिए?',
        repeat: 'माफ़ कीजिए, आपको कहाँ जाना है?',
        hint: 'हाँ कहिए और विनम्रता से डाकघर का रास्ता पूछिए।',
      },
      t2: {
        ai: 'ज़रूर! सीधे जाइए, फिर ट्रैफ़िक लाइट पर बाएँ मुड़िए।',
        repeat: 'माफ़ कीजिए, क्या आपको जानना है कि वह कितनी दूर है?',
        hint: 'पूछिए कि वह जगह कितनी दूर है।',
      },
      t3: {
        ai: 'लगभग पाँच मिनट का पैदल रास्ता है। ट्रैफ़िक लाइट के बाद नुक्कड़ पर दाएँ मुड़िए। वह बैंक के बगल में, दवा की दुकान के सामने है।',
        repeat: 'माफ़ कीजिए, क्या बोलने की रफ़्तार ज़्यादा तेज़ थी?',
        hint: 'कहिए कि कृपया थोड़ा धीरे बोलें।',
      },
      t4: {
        ai: 'बिलकुल! सीधे जाइए। ट्रैफ़िक लाइट पर बाएँ मुड़िए।',
        repeat: 'माफ़ कीजिए, ट्रैफ़िक लाइट पर किस तरफ़ मुड़ना है?',
        hint: 'दोहराकर पुष्टि कीजिए: ट्रैफ़िक लाइट पर बाएँ मुड़ना है।',
      },
      t5: {
        ai: 'बिलकुल सही। फिर नुक्कड़ पर दाएँ मुड़िए। वह बैंक के बगल में है।',
        repeat: 'माफ़ कीजिए, मैंने वह जगह कहाँ बताई थी?',
        hint: 'दोहराइए कि यह बैंक के बगल में है।',
      },
      t6: {
        ai: 'बिलकुल! वह आपको आसानी से मिल जाएगा। आपका दिन अच्छा बीते!',
        repeat: 'माफ़ कीजिए, धन्यवाद देने के लिए क्या कहना ठीक होगा?',
        hint: 'धन्यवाद कहिए और बताइए कि यह बहुत मददगार था।',
      },
    },
  },
  items: {
    'directions-excuse-me-could-you-help-me-please': 'क्षमा कीजिए, क्या आप मेरी मदद कर सकते हैं?',
    'directions-where-is-the-station': 'स्टेशन कहाँ है?',
    'directions-could-you-tell-me-how-to-get-to-the-post-office':
      'क्या आप बता सकते हैं कि डाकघर कैसे पहुँचें?',
    'directions-how-far-is-it': 'कितनी दूर है?',
    'directions-go-straight-on': 'सीधे जाइए।',
    'directions-turn-left-at-the-traffic-lights': 'ट्रैफ़िक लाइट पर बाएँ मुड़िए।',
    'directions-turn-right-at-the-corner': 'नुक्कड़ पर दाएँ मुड़िए।',
    'directions-it-s-next-to-the-bank': 'यह बैंक के बगल में है।',
    'directions-it-s-opposite-the-chemist': 'यह केमिस्ट के सामने है।',
    'directions-it-s-about-five-minutes-walk': 'यहाँ से लगभग पाँच मिनट पैदल का रास्ता है।',
    'directions-could-you-speak-more-slowly-please': 'क्या आप थोड़ा धीरे बोल सकते हैं?',
    'directions-thanks-a-lot-that-s-very-helpful': 'बहुत धन्यवाद। यह बहुत मददगार है।',
    'directions-station-word': 'स्टेशन',
    'directions-bank-word': 'बैंक',
    'directions-post-office-word': 'डाकघर',
    'directions-chemist-word': 'केमिस्ट',
    'directions-traffic-lights-word': 'ट्रैफ़िक लाइट',
    'directions-corner-word': 'नुक्कड़',
    'directions-left-word': 'बाएँ',
    'directions-right-word': 'दाएँ',
  },
  exercises: {
    'directions-01-mcq': {
      promptNative: 'आपको किसी अजनबी से मदद माँगनी है। क्या कहना ठीक होगा?',
    },
    'directions-02-listen-pick': {},
    'directions-03-speak': {
      native: 'क्षमा कीजिए, क्या आप मेरी मदद कर सकते हैं?',
    },
    'directions-04-dictation': {},
    'directions-05-mcq': {
      promptNative: 'पूछिए कि स्टेशन कहाँ है।',
    },
    'directions-06-gap': {
      native: 'स्टेशन कहाँ है?',
    },
    'directions-07-speak': {
      native: 'स्टेशन कहाँ है?',
    },
    'directions-08-mcq': {
      promptNative: 'डाकघर का रास्ता विनम्रता से पूछिए।',
    },
    'directions-09-gap': {
      native: 'क्या आप बता सकते हैं कि डाकघर कैसे पहुँचें?',
    },
    'directions-10-order-words': {
      promptNative: 'क्या आप बता सकते हैं कि वहाँ कैसे पहुँचें?',
    },
    'directions-11-reply-speak': {
      hint: 'नमस्ते, क्या मैं आपकी मदद करूँ?',
    },
    'directions-12-mcq': {
      promptNative: 'पूछिए कि जगह कितनी दूर है।',
    },
    'directions-13-listen-pick': {},
    'directions-14-speak': {
      native: 'कितनी दूर है?',
    },
    'directions-15-mcq': {
      promptNative: 'आपको सीधे चलते रहना है, मुड़ना नहीं। सही वाक्य चुनिए।',
    },
    'directions-16-gap': {
      native: 'सीधे जाइए।',
    },
    'directions-17-reply-speak': {
      hint: '(रास्ता बताइए) माफ़ कीजिए, यहाँ से स्टेशन कैसे पहुँचें?',
    },
    'directions-18-mcq': {
      promptNative: 'आपको ट्रैफ़िक लाइट पर बाएँ जाना है। सही वाक्य चुनिए।',
    },
    'directions-19-listen-pick': {},
    'directions-20-order-words': {
      promptNative: 'ट्रैफ़िक लाइट पर बाएँ मुड़िए।',
    },
    'directions-21-dictation': {},
    'directions-22-mcq': {
      promptNative: 'आपको नुक्कड़ पर दाएँ जाना है। सही वाक्य चुनिए।',
    },
    'directions-23-gap': {
      native: 'नुक्कड़ पर दाएँ मुड़िए।',
    },
    'directions-24-speak': {
      native: 'नुक्कड़ पर दाएँ मुड़िए।',
    },
    'directions-25-mcq': {
      promptNative: 'डाकघर बैंक के बगल में है। सही वाक्य चुनिए।',
    },
    'directions-26-gap': {
      native: 'यह बैंक के बगल में है।',
    },
    'directions-27-order-words': {
      promptNative: 'यह बैंक के बगल में है।',
    },
    'directions-28-reply-speak': {
      hint: '(रास्ता बताइए) डाकघर कहाँ है?',
    },
    'directions-29-mcq': {
      promptNative: 'बैंक सड़क के उस पार, केमिस्ट के सामने है। सही वाक्य चुनिए।',
    },
    'directions-30-listen-pick': {},
    'directions-31-type-gap': {
      native: 'बैंक सड़क के उस पार है। यह केमिस्ट के सामने है।',
    },
    'directions-32-dictation': {},
    'directions-33-mcq': {
      promptNative: 'जगह पैदल पाँच मिनट दूर है। सही वाक्य चुनिए।',
    },
    'directions-34-listen-pick': {},
    'directions-35-gap': {
      native: 'यहाँ से लगभग पाँच मिनट पैदल का रास्ता है।',
    },
    'directions-36-speak': {
      native: 'यहाँ से लगभग पाँच मिनट पैदल का रास्ता है।',
    },
    'directions-37-mcq': {
      promptNative: 'किसी की बोलने की गति बहुत तेज़ है। क्या कहना ठीक होगा?',
    },
    'directions-38-order-words': {
      promptNative: 'क्या आप थोड़ा धीरे बोल सकते हैं?',
    },
    'directions-39-speak': {
      native: 'क्या आप थोड़ा धीरे बोल सकते हैं?',
    },
    'directions-40-mcq': {
      promptNative: 'एक अजनबी ने आपको रास्ता बताया। क्या कहना ठीक होगा?',
    },
    'directions-41-listen-pick': {},
    'directions-42-speak': {
      native: 'बहुत धन्यवाद। यह बहुत मददगार है।',
    },
    'directions-43-match-pairs': {
      promptNative: 'दिशा बताने वाले हर शब्द को उसके हिंदी अर्थ से मिलाइए।',
      pairs: {
        station: 'स्टेशन',
        bank: 'बैंक',
        'post office': 'डाकघर',
        chemist: 'केमिस्ट',
      },
    },
    'directions-44-match-pairs': {
      promptNative: 'दिशा बताने वाले हर शब्द को उसके हिंदी अर्थ से मिलाइए।',
      pairs: {
        'traffic lights': 'ट्रैफ़िक लाइट',
        corner: 'नुक्कड़',
        left: 'बाएँ',
        right: 'दाएँ',
      },
    },
  },
};

// Hindi translations of Sam's spoken lines, kept as chapter content.
export const directionsSamLinesHi: Record<string, string> = {
  t1: 'नमस्ते! लगता है आपको रास्ता नहीं मिल रहा है। क्या मैं आपकी मदद करूँ?',
  t2: 'ज़रूर! सीधे जाइए, फिर ट्रैफ़िक लाइट पर बाएँ मुड़िए।',
  t3: 'लगभग पाँच मिनट पैदल का रास्ता है। लाइट के बाद नुक्कड़ पर दाएँ मुड़िए, और यह बैंक के बगल में, केमिस्ट के सामने है।',
  t4: 'बिल्कुल! सीधे जाइए। ट्रैफ़िक लाइट पर बाएँ मुड़िए।',
  t5: 'सही है। फिर नुक्कड़ पर दाएँ मुड़िए। यह बैंक के बगल में है।',
  t6: 'बिल्कुल! इसे पहचानना आसान है। आपका दिन शुभ हो!',
};
