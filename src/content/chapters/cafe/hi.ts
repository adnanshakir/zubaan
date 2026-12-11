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
  },
  items: {
    'cafe-ask-for-tea': 'क्या मुझे एक चाय मिल सकती है, कृपया?',
    'cafe-eat-in-or-take-away': 'यहीं खाना है या पैक करवाकर ले जाना है?',
    'cafe-how-much': 'यह कितने का है?',
    'cafe-menu': 'खाने-पीने की चीज़ों की सूची',
    'cafe-bill': 'भुगतान की कुल रकम वाला बिल',
    'cafe-flat-white': 'एस्प्रेसो और बारीक झाग वाले गर्म दूध की कॉफ़ी',
  },
  exercises: {
    'cafe-match-words': {
      pairs: {
        menu: 'खाने-पीने की चीज़ों की सूची',
        bill: 'भुगतान की कुल रकम वाला बिल',
        'flat white': 'एस्प्रेसो और बारीक झाग वाले गर्म दूध की कॉफ़ी',
      },
    },
    'cafe-polite-order': {
      promptHi: 'चाय माँगने का सबसे विनम्र तरीका कौन सा है?',
      explanation: '"Could I have..." और "please" से ऑर्डर विनम्र लगता है।',
    },
    'cafe-listen-tea': { explanation: '"I", "a tea" और "please" को ध्यान से सुनें।' },
    'cafe-gap-have': {
      hi: 'क्या मुझे एक चाय मिल सकती है, कृपया?',
      explanation: '"could" के बाद क्रिया का मूल रूप "have" आता है।',
    },
    'cafe-order-flat-white': {
      promptHi: 'क्या मुझे एक फ़्लैट वाइट कॉफ़ी मिल सकती है, कृपया?',
      explanation: '"Could I have" के बाद पेय का नाम और "please" लगाएँ।',
    },
    'cafe-type-much': { hi: 'यह कितने का है?', explanation: 'कीमत पूछने के लिए "how much" कहें।' },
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
