const messages = {
  en: [
    "Verify your JomKumpul Campus email",
    "Use this code to verify your email for parent registration.",
    "It expires in 5 minutes. Do not share it with anyone. If you didn't request this code, ignore this email."
  ],
  ms: [
    "Sahkan e-mel JomKumpul Campus anda",
    "Gunakan kod ini untuk mengesahkan e-mel anda bagi pendaftaran ibu bapa.",
    "Kod ini tamat tempoh dalam 5 minit. Jangan kongsikannya dengan sesiapa. Abaikan e-mel ini jika anda tidak meminta kod ini."
  ],
  ta: [
    "உங்கள் JomKumpul Campus மின்னஞ்சலைச் சரிபார்க்கவும்",
    "பெற்றோர் பதிவுக்காக உங்கள் மின்னஞ்சலைச் சரிபார்க்க இந்தக் குறியீட்டைப் பயன்படுத்தவும்.",
    "இது 5 நிமிடங்களில் காலாவதியாகும். இதை யாருடனும் பகிர வேண்டாம். இந்தக் குறியீட்டை நீங்கள் கோரவில்லை என்றால் இந்த மின்னஞ்சலைப் புறக்கணிக்கவும்."
  ]
};

export function verificationMessage(from, email, code, language) {
  const [subject, intro, warning] = messages[language] ?? messages.en;
  return {
    FromEmailAddress: "JomKumpul Campus <" + from + ">",
    Destination: { ToAddresses: [email] },
    Content: {
      Simple: {
        Subject: { Charset: "UTF-8", Data: subject },
        Body: { Text: { Charset: "UTF-8", Data: [intro, code, warning, "JomKumpul Campus"].join("\n\n") } }
      }
    }
  };
}
