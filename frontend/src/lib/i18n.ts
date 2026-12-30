export type UiLangCode = "en-IN" | "ta-IN" | "bn-IN" | "te-IN";

export type UiCopy = {
  next: string;
  samjhaNahi: string;
  askDoubt: string;
  podcast: string;
  flashcard: string;
  askBtn: string;
  speakBtn: string;
  stopSendBtn: string;
  tapHint: string;
  doubtPlaceholder: string;
  starter1: string;
  starter2: string;
  originalPdf: string;
  checkReplyBtn: string;
};

export const UI_COPY: Record<UiLangCode, UiCopy> = {
  "en-IN": {
    next: "Aage badho",
    samjhaNahi: "Samjha nahi",
    askDoubt: "Ask a doubt",
    podcast: "2-Host Podcast",
    flashcard: "Visual Flashcard",
    askBtn: "Pucho",
    speakBtn: "Speak (M)",
    stopSendBtn: "Stop & send (M)",
    tapHint: "Tap any line to hear why it mattered.",
    doubtPlaceholder: "Is chapter ke baare mein koi bhi sawaal pucho...",
    starter1: "Iska simple example do",
    starter2: "Ye kyun zaroori hai?",
    originalPdf: "Original PDF ↗",
    checkReplyBtn: "Check reply",
  },
  "ta-IN": {
    next: "அடுத்து செல்லவும்",
    samjhaNahi: "புரியவில்லை",
    askDoubt: "சந்தேகம் கேளுங்கள்",
    podcast: "2-ஹோஸ்ட் பாட்காஸ்ட்",
    flashcard: "காட்சி ஃபிளாஷ்கார்டு",
    askBtn: "கேளுங்கள்",
    speakBtn: "பேசுங்கள் (M)",
    stopSendBtn: "நிறுத்தி அனுப்பு (M)",
    tapHint: "ஏன் முக்கியம் என்பதைக் கேட்க எந்த வரியையும் தட்டவும்.",
    doubtPlaceholder: "இந்தப் பகுதி பற்றி எந்தக் கேள்வியும் கேளுங்கள்...",
    starter1: "எளிய உதாரணம் கொடுங்கள்",
    starter2: "இது ஏன் முக்கியம்?",
    originalPdf: "மூல PDF ↗",
    checkReplyBtn: "பதிலைச் சரிபார்",
  },
  "bn-IN": {
    next: "এগিয়ে যান",
    samjhaNahi: "বুঝিনি",
    askDoubt: "প্রশ্ন করুন",
    podcast: "২-হোস্ট পডকাস্ট",
    flashcard: "ভিজ্যুয়াল ফ্ল্যাশকার্ড",
    askBtn: "জিজ্ঞাসা করুন",
    speakBtn: "বলুন (M)",
    stopSendBtn: "থামিয়ে পাঠান (M)",
    tapHint: "কেন জরুরি শুনতে যেকোনো লাইনে ট্যাপ করুন।",
    doubtPlaceholder: "এই অধ্যায় নিয়ে যেকোনো প্রশ্ন করুন...",
    starter1: "সহজ একটি উদাহরণ দিন",
    starter2: "এটা কেন জরুরি?",
    originalPdf: "মূল PDF ↗",
    checkReplyBtn: "উত্তর যাচাই করুন",
  },
  "te-IN": {
    next: "ముందుకు వెళ్ళండి",
    samjhaNahi: "అర్థం కాలేదు",
    askDoubt: "సందేహం అడగండి",
    podcast: "2-హోస్ట్ పాడ్‌కాస్ట్",
    flashcard: "విజువల్ ఫ్లాష్‌కార్డ్",
    askBtn: "అడగండి",
    speakBtn: "మాట్లాడండి (M)",
    stopSendBtn: "ఆపి పంపండి (M)",
    tapHint: "ఎందుకు ముఖ్యమో వినడానికి ఏ లైన్‌నైనా ట్యాప్ చేయండి.",
    doubtPlaceholder: "ఈ చాప్టర్ గురించి ఏదైనా ప్రశ్న అడగండి...",
    starter1: "దీనికి సులభమైన ఉదాహరణ ఇవ్వండి",
    starter2: "ఇది ఎందుకు ముఖ్యం?",
    originalPdf: "అసలు PDF ↗",
    checkReplyBtn: "సమాధానం తనిఖీ చేయి",
  },
};

export function getOriginalPdfUrl(paperId: string, meta?: string): string | null {
  const id = (paperId || "").trim().toLowerCase();
  if (id === "attention-story" || id === "story" || id === "attention" || id === "full") {
    return "https://arxiv.org/pdf/1706.03762.pdf";
  }
  if (id === "lora") {
    return "https://arxiv.org/pdf/2106.09685.pdf";
  }
  if (id === "cot") {
    return "https://arxiv.org/pdf/2201.11903.pdf";
  }
  const haystack = `${paperId || ""} ${meta || ""}`;
  const dotMatch = haystack.match(/\b(\d{4}\.\d{4,5})\b/);
  if (dotMatch) {
    return `https://arxiv.org/pdf/${dotMatch[1]}.pdf`;
  }
  const dashMatch = id.match(/arxiv-(\d{4})-(\d{4,5})/);
  if (dashMatch) {
    return `https://arxiv.org/pdf/${dashMatch[1]}.${dashMatch[2]}.pdf`;
  }
  return null;
}
