import type { ChapterTranslation } from '../authoring.js';

export const introductionsChapterHi: ChapterTranslation = {
  lang: 'hi',
  chapter: {
    title: 'परिचय',
    canDo: 'मैं नए व्यक्ति से मिलते समय अपना परिचय दे सकता/सकती हूँ और सरल सवाल पूछ सकता/सकती हूँ।',
    lessons: {
      '1': { title: 'पहचानें' },
      '2': { title: 'वाक्य बनाएँ' },
      '3': { title: 'बोलें' },
      '4': { title: 'चुनौती' },
    },
    closingLine: 'फिर मिलेंगे, रवि!',
    turns: {
      t1: {
        ai: 'नमस्ते! मेरा नाम मीरा है। अभी-अभी पड़ोस वाले घर में रहना शुरू किया है। आपका नाम क्या है?',
        repeat: 'माफ़ कीजिए, आपका नाम क्या है?',
        hint: 'अपना नाम बताइए और कहिए कि आपसे मिलकर अच्छा लगा।',
      },
      t2: {
        ai: 'रवि, आपसे भी मिलकर अच्छा लगा! आप कहाँ से हैं?',
        repeat: 'माफ़ कीजिए, आप कहाँ से हैं?',
        hint: 'बताइए कि आप पुणे से हैं।',
      },
      t3: {
        ai: 'अच्छा। और अब आपका घर कहाँ है?',
        repeat: 'माफ़ कीजिए, अब आपका घर कहाँ है?',
        hint: 'बताइए कि आप अब दिल्ली में रहते हैं।',
      },
      t4: {
        ai: 'और रवि, आपका काम क्या है?',
        repeat: 'माफ़ कीजिए, आपका काम क्या है?',
        hint: 'बताइए कि आप शिक्षक हैं।',
      },
      t5: {
        ai: 'पार्क रोड पर स्टेशन से थोड़ा आगे जो अस्पताल है, वहीं नर्स के तौर पर मेरा काम है।',
        repeat: 'माफ़ कीजिए, बात ठीक से सुनाई नहीं दी। आपका सवाल क्या है?',
        hint: 'कहिए कि आपने बात ठीक से नहीं सुनी, कृपया दोबारा कहें।',
      },
      t6: {
        ai: 'मैंने कहा कि अस्पताल में नर्स के तौर पर मेरा काम है। खैर, आपसे मिलकर बहुत अच्छा लगा!',
        repeat: 'आपसे मिलकर बहुत अच्छा लगा। आपका जवाब क्या होगा?',
        hint: 'विनम्रता से कहिए कि आपसे भी मिलकर अच्छा लगा।',
      },
    },
  },
  items: {
    'introductions-hi-i-m-ravi': 'नमस्ते, मैं रवि हूँ।',
    'introductions-nice-to-meet-you': 'आपसे मिलकर अच्छा लगा।',
    'introductions-nice-to-meet-you-too': 'आपसे भी मिलकर अच्छा लगा।',
    'introductions-what-s-your-name': 'आपका नाम क्या है?',
    'introductions-how-do-you-spell-that': 'आप उसकी स्पेलिंग कैसे बताते हैं?',
    'introductions-where-are-you-from': 'आप कहाँ से हैं?',
    'introductions-i-m-from-pune': 'मैं पुणे से हूँ।',
    'introductions-i-live-in-delhi': 'मैं दिल्ली में रहता/रहती हूँ।',
    'introductions-i-work-as-a-teacher': 'मैं शिक्षक के रूप में काम करता/करती हूँ।',
    'introductions-i-m-twenty-four-years-old': 'मैं चौबीस साल का/की हूँ।',
    'introductions-sorry-could-you-say-that-again-please':
      'माफ़ कीजिए, क्या आप दोबारा कह सकते हैं?',
    'introductions-i-m-learning-english': 'मैं अंग्रेज़ी सीख रहा/रही हूँ।',
    'introductions-neighbour-word': 'पड़ोसी',
    'introductions-teacher-word': 'शिक्षक',
    'introductions-student-word': 'विद्यार्थी',
    'introductions-friend-word': 'दोस्त',
    'introductions-city-word': 'शहर',
    'introductions-family-word': 'परिवार',
    'introductions-name-word': 'नाम',
    'introductions-work-word': 'काम',
  },
  exercises: {
    'introductions-01-mcq': {
      promptNative: 'नए पड़ोसी से मिलने पर आप अपना नाम कैसे बताएँगे?',
    },
    'introductions-02-listen-pick': {},
    'introductions-03-order-words': {
      promptNative: 'नमस्ते, मैं रवि हूँ, आपका नया पड़ोसी।',
    },
    'introductions-04-speak': {},
    'introductions-05-gap': {
      native: 'आप किसी से पहली बार मिल रहे हैं।',
    },
    'introductions-06-listen-pick': {},
    'introductions-07-speak': {},
    'introductions-08-mcq': {
      promptNative: 'कोई कहता है "Nice to meet you." आप क्या जवाब देंगे?',
    },
    'introductions-09-type-gap': {
      native: 'आपसे भी मिलकर अच्छा लगा।',
    },
    'introductions-10-reply-speak': {
      hint: 'आपसे मिलकर अच्छा लगा।',
    },
    'introductions-11-mcq': {
      promptNative: 'नए पड़ोसी से उनका नाम पूछिए।',
    },
    'introductions-12-gap': {
      native: 'आपका नाम क्या है?',
    },
    'introductions-13-order-words': {
      promptNative: 'माफ़ कीजिए, आपका नाम क्या था?',
    },
    'introductions-14-dictation': {},
    'introductions-15-mcq': {
      promptNative: 'आपने नाम ठीक से नहीं सुना। स्पेलिंग पूछिए।',
    },
    'introductions-16-order-words': {
      promptNative: 'आप उसकी स्पेलिंग कैसे बताते हैं?',
    },
    'introductions-17-speak': {},
    'introductions-18-mcq': {
      promptNative: 'किसी से पूछिए कि वे कहाँ से हैं।',
    },
    'introductions-19-gap': {
      native: 'आप कहाँ से हैं?',
    },
    'introductions-20-listen-pick': {},
    'introductions-21-reply-speak': {
      hint: 'आप कहाँ से हैं?',
    },
    'introductions-22-mcq': {
      promptNative: 'अपना शहर बताइए।',
    },
    'introductions-23-type-gap': {
      native: 'मैं पुणे से हूँ।',
    },
    'introductions-24-speak': {},
    'introductions-25-mcq': {
      promptNative: 'बताइए कि आप कहाँ रहते हैं।',
    },
    'introductions-26-gap': {
      native: 'मैं दिल्ली में रहता/रहती हूँ।',
    },
    'introductions-27-order-words': {
      promptNative: 'मैं अपने परिवार के साथ दिल्ली में रहता/रहती हूँ।',
    },
    'introductions-28-dictation': {},
    'introductions-29-mcq': {
      promptNative: 'आप शिक्षक हैं। अपना काम बताइए।',
    },
    'introductions-30-gap': {
      native: 'मैं शिक्षक के रूप में काम करता/करती हूँ।',
    },
    'introductions-31-speak': {},
    'introductions-32-reply-speak': {
      hint: 'आप क्या काम करते हैं?',
    },
    'introductions-33-mcq': {
      promptNative: 'आप चौबीस साल के हैं। अपनी उम्र बताइए।',
    },
    'introductions-34-type-gap': {
      native: 'मैं चौबीस साल का/की हूँ।',
    },
    'introductions-35-listen-pick': {},
    'introductions-36-speak': {},
    'introductions-37-mcq': {
      promptNative: 'आपने किसी की बात ठीक से नहीं सुनी।',
    },
    'introductions-38-order-words': {
      promptNative: 'माफ़ कीजिए, क्या आप दोबारा कह सकते हैं?',
    },
    'introductions-39-speak': {},
    'introductions-40-mcq': {
      promptNative: 'बताइए कि आप अंग्रेज़ी सीख रहे हैं।',
    },
    'introductions-41-gap': {
      native: 'मैं अंग्रेज़ी सीख रहा/रही हूँ।',
    },
    'introductions-42-dictation': {},
    'introductions-43-match-pairs': {
      promptNative: 'परिचय के हर शब्द को उसके हिंदी अर्थ से मिलाइए।',
      pairs: {
        neighbour: 'पड़ोसी',
        teacher: 'शिक्षक',
        student: 'विद्यार्थी',
        friend: 'दोस्त',
      },
    },
    'introductions-44-match-pairs': {
      promptNative: 'परिचय के हर शब्द को उसके हिंदी अर्थ से मिलाइए।',
      pairs: {
        city: 'शहर',
        family: 'परिवार',
        name: 'नाम',
        work: 'काम',
      },
    },
  },
};
