import type { ChapterTranslation } from '../authoring.js';

export const cafeChapterHi: ChapterTranslation = {
  lang: 'hi',
  chapter: {
    title: 'कैफ़े में',
    canDo:
      'मैं विनम्रता से ऑर्डर दे सकता/सकती हूँ, बता सकता/सकती हूँ कि कहाँ खाना है और कीमत पूछ सकता/सकती हूँ।',
    lessons: {
      '1': { title: 'पहचानें' },
      '2': { title: 'वाक्य बनाएँ' },
      '3': { title: 'बोलें' },
      '4': { title: 'चुनौती' },
    },
    closingLine: 'कार्ड से भुगतान ठीक है। यह रही आपकी रसीद। चाय और सैंडविच का आनंद लीजिए!',
    turns: {
      t1: {
        ai: 'नमस्ते, स्वागत है! आपके लिए क्या लाएँ?',
        repeat: 'माफ़ कीजिए, आज आपके लिए क्या लाएँ?',
        hint: 'विनम्रता से एक चाय माँगें।',
      },
      t2: {
        ai: 'ज़रूर। क्या खाने के लिए भी कुछ चाहिए?',
        repeat: 'माफ़ कीजिए, क्या खाने के लिए भी कुछ चाहिए?',
        hint: 'बताएँ कि आप एक चीज़ सैंडविच लेना चाहते हैं।',
      },
      t3: {
        ai: 'बिलकुल। क्या आपको और कुछ चाहिए?',
        repeat: 'माफ़ कीजिए, क्या आपको और कुछ चाहिए?',
        hint: 'थोड़ा पानी माँगें।',
      },
      t4: {
        ai: 'ठीक है। बस इतना ही?',
        repeat: 'माफ़ कीजिए, बस इतना ही?',
        hint: 'बताएँ कि बस इतना ही चाहिए।',
      },
      t5: {
        ai: 'बढ़िया। आपका ऑर्डर पाँच मिनट में तैयार हो जाएगा।',
        repeat: 'आपका ऑर्डर जल्द ही तैयार हो जाएगा। क्या आपका कोई सवाल है?',
        hint: 'पूछें कि कुल कितने पैसे हुए।',
      },
      t6: {
        ai: 'कुल ढाई सौ रुपये हुए।',
        repeat: 'कुल ढाई सौ रुपये हुए। भुगतान किस तरह करना है?',
        hint: 'पूछें कि क्या आप कार्ड से भुगतान कर सकते हैं।',
      },
    },
  },
  items: {
    'cafe-sandwich-word': 'सैंडविच',
    'cafe-slice-of-cake-word': 'केक का टुकड़ा',
    'cafe-water-word': 'पानी',
    'cafe-card-word': 'कार्ड',
    'cafe-no-sugar': 'चीनी नहीं, धन्यवाद।',
    'cafe-water': 'क्या मुझे थोड़ा पानी मिल सकता है, कृपया?',
    'cafe-pay-by-card': 'क्या मैं कार्ड से भुगतान कर सकता/सकती हूँ?',
    'cafe-thats-all': 'बस इतना ही, धन्यवाद।',
    'cafe-slice-of-cake': 'केक का एक टुकड़ा, कृपया।',
    'cafe-cheese-sandwich': 'मैं एक चीज़ सैंडविच लूँगा/लूँगी, कृपया।',

    'cafe-ask-for-tea': 'क्या मुझे एक चाय मिल सकती है, कृपया?',
    'cafe-eat-in-or-take-away': 'यहीं खाना है या पैक करवाकर ले जाना है?',
    'cafe-how-much': 'यह कितने का है?',
    'cafe-menu': 'खाने-पीने की चीज़ों की सूची',
    'cafe-bill': 'भुगतान की कुल रकम वाला बिल',
    'cafe-flat-white': 'एस्प्रेसो और बारीक झाग वाले गर्म दूध की कॉफ़ी',
  },
  exercises: {
    'cafe-price-mcq': {
      promptNative: 'कैफ़े में कीमत पूछने का सबसे स्वाभाविक तरीका कौन-सा है?',
    },
    'cafe-price-gap': {
      native: 'यह कितने का है?',
    },
    'cafe-price-speak': {},
    'cafe-price-flat-white-dictation': {},
    'cafe-eat-in-mcq': {
      promptNative:
        'वेटर पूछता है "Eat in or take away?" आप यहीं बैठकर खाना चाहते हैं। सही जवाब चुनिए।',
    },
    'cafe-eat-in-listen': {},
    'cafe-eat-in-order': {
      promptNative: 'मैं यहीं बैठकर खाना चाहूँगा/चाहूँगी, कृपया।',
    },
    'cafe-menu-listen': {},
    'cafe-menu-order': {
      promptNative: 'क्या हमें मेन्यू मिल सकता है, कृपया?',
    },
    'cafe-menu-tea-reply': {
      hint: 'क्या आप ऑर्डर देने के लिए तैयार हैं?',
    },
    'cafe-bill-listen': {},
    'cafe-bill-gap': {
      native: 'आप भुगतान करना चाहते हैं।',
    },
    'cafe-bill-order': {
      promptNative: 'क्या हमें बिल मिल सकता है, कृपया?',
    },
    'cafe-bill-reply': {
      hint: 'और कुछ?',
    },
    'cafe-flat-white-listen': {},
    'cafe-flat-white-type': {
      native: 'एक फ़्लैट व्हाइट, कृपया।',
    },
    'cafe-flat-white-dictation': {},
    'cafe-no-sugar-mcq': {
      promptNative: 'आप चाय में चीनी नहीं चाहते।',
    },
    'cafe-no-sugar-order': {
      promptNative: 'मेरी चाय में चीनी नहीं, कृपया।',
    },
    'cafe-no-sugar-speak': {},
    'cafe-water-listen': {},
    'cafe-water-gap': {
      native: 'क्या मुझे थोड़ा पानी मिल सकता है, कृपया?',
    },
    'cafe-water-reply': {
      hint: 'आप कुछ पीना चाहेंगे/चाहेंगी?',
    },
    'cafe-card-mcq': {
      promptNative: 'कार्ड से भुगतान के लिए आप क्या कहेंगे?',
    },
    'cafe-card-order': {
      promptNative: 'क्या मैं कार्ड से भुगतान कर सकता/सकती हूँ, कृपया?',
    },
    'cafe-card-dictation': {},
    'cafe-thats-all-mcq': {
      promptNative: 'वेटर पूछता है "Anything else?" आपको और कुछ नहीं चाहिए।',
    },
    'cafe-thats-all-type': {
      native: 'नहीं, बस इतना ही, धन्यवाद।',
    },
    'cafe-thats-all-speak': {},
    'cafe-match-food-and-payment': {
      promptNative: 'कैफ़े के हर शब्द को उसके हिंदी अर्थ से मिलाइए।',
      pairs: {
        sandwich: 'सैंडविच',
        'slice of cake': 'केक का टुकड़ा',
        water: 'पानी',
        card: 'कार्ड',
      },
    },
    'cafe-cake-listen': {},
    'cafe-cake-order': {
      promptNative: 'क्या मुझे केक का एक टुकड़ा मिल सकता है, कृपया?',
    },
    'cafe-cake-speak': {},
    'cafe-sandwich-mcq': {
      promptNative: 'ऑर्डर देने का सबसे स्वाभाविक तरीका कौन-सा है?',
    },
    'cafe-sandwich-type': {
      native: 'मैं एक चीज़ सैंडविच लूँगा/लूँगी, कृपया।',
    },
    'cafe-sandwich-reply': {
      hint: 'मैं आपके लिए क्या ला सकता/सकती हूँ?',
    },

    'cafe-match-words': {
      promptNative: 'कैफ़े के हर शब्द को उसके हिंदी अर्थ से मिलाइए।',
      pairs: {
        menu: 'खाने-पीने की चीज़ों की सूची',
        bill: 'भुगतान की कुल रकम वाला बिल',
        'flat white': 'एस्प्रेसो और बारीक झाग वाले गर्म दूध की कॉफ़ी',
      },
    },
    'cafe-polite-order': {
      promptNative: 'चाय माँगने का सबसे विनम्र तरीका कौन सा है?',
      explanation: '"Could I have..." और "please" से ऑर्डर विनम्र लगता है।',
    },
    'cafe-listen-tea': { explanation: '"I", "a tea" और "please" को ध्यान से सुनें।' },
    'cafe-gap-have': {
      native: 'क्या मुझे एक चाय मिल सकती है, कृपया?',
      explanation: '"could" के बाद क्रिया का मूल रूप "have" आता है।',
    },
    'cafe-order-flat-white': {
      promptNative: 'क्या मुझे एक फ़्लैट वाइट कॉफ़ी मिल सकती है, कृपया?',
      explanation: '"Could I have" के बाद पेय का नाम और "please" लगाएँ।',
    },
    'cafe-type-much': {
      native: 'यह कितने का है?',
      explanation: 'कीमत पूछने के लिए "how much" कहें।',
    },
    'cafe-speak-tea': {},
    'cafe-dictation-eat-in': {
      explanation:
        '"Eat in" का मतलब कैफ़े में खाना है। "Take away" का मतलब पैक करवाकर साथ ले जाना है।',
    },
    'cafe-reply-eat-in': {
      hint: 'बताएँ कि आप यहीं खाएँगे या ऑर्डर साथ ले जाएँगे।',
      explanation: '"eat in" या "take away" चुनें और "please" जोड़ें।',
    },
  },
};
