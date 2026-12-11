export const LOCALES = ["en", "hi"] as const;
export type Locale = (typeof LOCALES)[number];
export const isLocale = (s: string): s is Locale => (LOCALES as readonly string[]).includes(s);

const en = {
  nav: { models: "Models", emi: "EMI calculator", savings: "Savings", visit: "Visit us", testRide: "Book a test ride", staff: "Staff login" },
  hero: {
    eyebrow: "Electric scooters & EVs · Sales, finance and service",
    title1: "Ride electric.",
    title2: "Pay less every kilometre.",
    lead: "Bohre Brothers helps families and small businesses switch to electric — honest advice, easy in-house EMI, registration and insurance handled, and a service bay that knows your battery.",
    ctaModels: "See the models",
    ctaRide: "Book a free test ride",
    stat1: "Starting from", stat2: "Running cost / km", stat3: "In-house EMI from",
  },
  catalogue: { title: "Pick your ride", lead: "Prices are ex-showroom including GST. On-road price depends on insurance and registration.", range: "Range", top: "Top speed", battery: "Battery", charge: "Charge time", motor: "Motor", details: "Details", noReg: "No registration or licence needed", from: "from", colours: "Colours", certified: "certified range", hours: "h", variants: "Variants", warranty: "Warranty", batteryWarranty: "Battery warranty", years: "years", enquire: "Enquire about this model", back: "All models" },
  emi: { title: "EMI calculator", lead: "Try different down payments and tenures. Final terms are confirmed at the showroom after KYC.", price: "Vehicle price", down: "Down payment", tenure: "Tenure", months: "months", rate: "Interest rate (flat, p.a.)", monthly: "Monthly EMI", totalInterest: "Total interest", totalPayable: "Total payable", note: "Indicative only. In-house EMI is offered at a flat rate; the equivalent reducing rate is shown for comparison.", effective: "Equivalent reducing rate" },
  savings: { title: "What will you save?", lead: "Compare running costs with a petrol scooter. Move the slider to your daily distance.", daily: "Daily distance", petrol: "Petrol scooter", ev: "Electric", perMonth: "per month", perYear: "Saved per year", assumptions: "Assumptions you can check: petrol ₹105/litre at 45 km/litre; electricity ₹8/unit; 3 kWh battery for ~110 km. Your numbers will vary." },
  story: { title: "Two brothers, one workshop, a lot of patience", body: "Bohre Brothers began as a small two-wheeler workshop. When electric scooters arrived, customers came to us with questions nobody was answering: how long will the battery last, what happens when it rains, who fixes it? We started selling EVs so we could answer those questions properly. Today we sell, finance, register and service electric vehicles under one roof — and we still pick up the phone.", p1: "Honest advice", p1b: "We’ll tell you if a low-speed scooter is enough — and when it isn’t.", p2: "Finance in-house", p2b: "Simple EMI with a clear schedule. No hidden charges.", p3: "Paperwork handled", p3b: "Registration, insurance and subsidy claims done for you.", p4: "Service that lasts", p4b: "Battery health checks and service reminders for every vehicle we sell." },
  form: { title: "Book a test ride or ask a question", lead: "Leave your number. We call back within working hours, usually the same day.", name: "Your name", phone: "Mobile number", city: "City / area", model: "Model you like", any: "Not sure yet", type: "I want to", typeRide: "Book a test ride", typeEnquiry: "Ask about price / EMI", typeCallback: "Get a call back", date: "Preferred date", message: "Anything else? (optional)", submit: "Send", sending: "Sending…", ok: "Thank you! We will call you shortly.", consent: "We use your number only to contact you about this enquiry." },
  visit: { title: "Visit the showroom", hours: "Open Monday–Saturday, 10 am – 8 pm · Sunday 11 am – 5 pm", directions: "Get directions", call: "Call", whatsapp: "WhatsApp us" },
  faq: { title: "Questions people ask", items: [
    ["Do I need a licence for every electric scooter?", "No. Low-speed scooters (top speed up to 25 km/h and motor up to 250 W) do not need registration or a driving licence. Faster models need both, and we handle the registration for you."],
    ["How long does the battery last?", "Most lithium batteries are rated for 1,000–2,000 full charge cycles, which is typically several years of daily use. Every model lists its battery warranty, and we track battery health at each service."],
    ["Can I charge at home?", "Yes. All our models charge from a normal 15A home socket. Charging time is listed on each model."],
    ["Is there a government subsidy?", "Central and state EV subsidies change from time to time. We check what applies on the day you buy and handle the paperwork; the price you see already reflects any subsidy passed on by the manufacturer."],
    ["What documents do I need for EMI?", "Aadhaar, PAN, a photo, address proof and a reference. We do the KYC at the showroom in about 15 minutes."],
  ] as [string, string][] },
  footer: { rights: "All rights reserved.", gst: "GSTIN" },
  whatsappMsg: "Hello Bohre Brothers, I am interested in an electric scooter.",
};

type Dict = typeof en;

const hi: Dict = {
  nav: { models: "मॉडल", emi: "EMI कैलकुलेटर", savings: "बचत", visit: "शोरूम", testRide: "टेस्ट राइड बुक करें", staff: "स्टाफ लॉगिन" },
  hero: {
    eyebrow: "इलेक्ट्रिक स्कूटर और EV · बिक्री, फाइनेंस और सर्विस",
    title1: "इलेक्ट्रिक चलाइए।",
    title2: "हर किलोमीटर पर कम खर्च।",
    lead: "बोहरे ब्रदर्स परिवारों और छोटे व्यापारियों को इलेक्ट्रिक पर आने में मदद करते हैं — सच्ची सलाह, आसान इन-हाउस EMI, रजिस्ट्रेशन और बीमा हमारी ज़िम्मेदारी, और बैटरी को समझने वाली सर्विस।",
    ctaModels: "मॉडल देखें",
    ctaRide: "मुफ़्त टेस्ट राइड",
    stat1: "शुरुआती कीमत", stat2: "प्रति किमी खर्च", stat3: "इन-हाउस EMI",
  },
  catalogue: { title: "अपनी सवारी चुनें", lead: "कीमतें एक्स-शोरूम हैं, GST सहित। ऑन-रोड कीमत बीमा और रजिस्ट्रेशन पर निर्भर है।", range: "रेंज", top: "टॉप स्पीड", battery: "बैटरी", charge: "चार्जिंग समय", motor: "मोटर", details: "पूरी जानकारी", noReg: "रजिस्ट्रेशन या लाइसेंस की ज़रूरत नहीं", from: "से शुरू", colours: "रंग", certified: "प्रमाणित रेंज", hours: "घं.", variants: "वेरिएंट", warranty: "वारंटी", batteryWarranty: "बैटरी वारंटी", years: "वर्ष", enquire: "इस मॉडल के बारे में पूछें", back: "सभी मॉडल" },
  emi: { title: "EMI कैलकुलेटर", lead: "अलग-अलग डाउन पेमेंट और अवधि आज़माएँ। अंतिम शर्तें KYC के बाद शोरूम पर तय होती हैं।", price: "वाहन की कीमत", down: "डाउन पेमेंट", tenure: "अवधि", months: "महीने", rate: "ब्याज दर (फ्लैट, सालाना)", monthly: "मासिक EMI", totalInterest: "कुल ब्याज", totalPayable: "कुल भुगतान", note: "यह केवल अनुमान है। इन-हाउस EMI फ्लैट दर पर है; तुलना के लिए बराबर रिड्यूसिंग दर दिखाई गई है।", effective: "बराबर रिड्यूसिंग दर" },
  savings: { title: "आप कितना बचाएँगे?", lead: "पेट्रोल स्कूटर से तुलना करें। स्लाइडर से रोज़ की दूरी चुनें।", daily: "रोज़ की दूरी", petrol: "पेट्रोल स्कूटर", ev: "इलेक्ट्रिक", perMonth: "प्रति माह", perYear: "सालाना बचत", assumptions: "मान्यताएँ: पेट्रोल ₹105/लीटर, 45 किमी/लीटर; बिजली ₹8/यूनिट; 3 kWh बैटरी से ~110 किमी। आपके आँकड़े अलग हो सकते हैं।" },
  story: { title: "दो भाई, एक वर्कशॉप, और बहुत धैर्य", body: "बोहरे ब्रदर्स की शुरुआत एक छोटी टू-व्हीलर वर्कशॉप से हुई। जब इलेक्ट्रिक स्कूटर आए, तो ग्राहक ऐसे सवाल लेकर आए जिनका जवाब कोई नहीं दे रहा था: बैटरी कितने साल चलेगी, बारिश में क्या होगा, खराब होने पर कौन ठीक करेगा? इन सवालों का सही जवाब देने के लिए हमने EV बेचना शुरू किया। आज हम एक ही छत के नीचे बिक्री, फाइनेंस, रजिस्ट्रेशन और सर्विस करते हैं — और आज भी फ़ोन उठाते हैं।", p1: "सच्ची सलाह", p1b: "अगर लो-स्पीड स्कूटर काफ़ी है तो हम बताएँगे — और कब नहीं।", p2: "इन-हाउस फाइनेंस", p2b: "साफ़ शेड्यूल के साथ आसान EMI। कोई छुपा चार्ज नहीं।", p3: "काग़ज़ी काम हमारा", p3b: "रजिस्ट्रेशन, बीमा और सब्सिडी क्लेम हम करते हैं।", p4: "भरोसेमंद सर्विस", p4b: "हर वाहन के लिए बैटरी हेल्थ जाँच और सर्विस रिमाइंडर।" },
  form: { title: "टेस्ट राइड बुक करें या सवाल पूछें", lead: "अपना नंबर छोड़ें। हम कामकाजी समय में, आमतौर पर उसी दिन कॉल करते हैं।", name: "आपका नाम", phone: "मोबाइल नंबर", city: "शहर / इलाका", model: "पसंदीदा मॉडल", any: "अभी तय नहीं", type: "मैं चाहता/चाहती हूँ", typeRide: "टेस्ट राइड बुक करना", typeEnquiry: "कीमत / EMI पूछना", typeCallback: "कॉल बैक", date: "पसंदीदा तारीख", message: "कुछ और? (वैकल्पिक)", submit: "भेजें", sending: "भेजा जा रहा है…", ok: "धन्यवाद! हम जल्द ही आपको कॉल करेंगे।", consent: "आपका नंबर केवल इसी पूछताछ के लिए उपयोग होगा।" },
  visit: { title: "शोरूम आइए", hours: "सोमवार–शनिवार, सुबह 10 – रात 8 · रविवार 11 – 5", directions: "रास्ता देखें", call: "कॉल करें", whatsapp: "व्हाट्सऐप करें" },
  faq: { title: "अक्सर पूछे जाने वाले सवाल", items: [
    ["क्या हर इलेक्ट्रिक स्कूटर के लिए लाइसेंस चाहिए?", "नहीं। लो-स्पीड स्कूटर (टॉप स्पीड 25 किमी/घं. तक और मोटर 250 W तक) के लिए रजिस्ट्रेशन या लाइसेंस नहीं चाहिए। तेज़ मॉडलों के लिए दोनों ज़रूरी हैं, और रजिस्ट्रेशन हम करवाते हैं।"],
    ["बैटरी कितने साल चलती है?", "ज़्यादातर लिथियम बैटरियाँ 1,000–2,000 फुल चार्ज साइकिल के लिए बनी होती हैं, यानी रोज़ के इस्तेमाल में कई साल। हर मॉडल पर बैटरी वारंटी लिखी है, और हर सर्विस पर हम बैटरी हेल्थ जाँचते हैं।"],
    ["क्या घर पर चार्ज कर सकते हैं?", "हाँ। सभी मॉडल घर के सामान्य 15A सॉकेट से चार्ज होते हैं। चार्जिंग समय हर मॉडल पर लिखा है।"],
    ["क्या सरकारी सब्सिडी मिलती है?", "केंद्र और राज्य की EV सब्सिडी समय-समय पर बदलती है। ख़रीद के दिन जो लागू हो, हम जाँचते हैं और काग़ज़ी काम करते हैं; दिखाई गई कीमत में निर्माता द्वारा दी गई सब्सिडी पहले से शामिल है।"],
    ["EMI के लिए कौन से दस्तावेज़ चाहिए?", "आधार, पैन, फ़ोटो, पते का प्रमाण और एक रेफ़रेंस। शोरूम पर KYC लगभग 15 मिनट में हो जाती है।"],
  ] },
  footer: { rights: "सर्वाधिकार सुरक्षित।", gst: "GSTIN" },
  whatsappMsg: "नमस्ते बोहरे ब्रदर्स, मुझे इलेक्ट्रिक स्कूटर के बारे में जानकारी चाहिए।",
};

export const dictionaries: Record<Locale, Dict> = { en, hi };
export const getDict = (l: Locale) => dictionaries[l];
export type { Dict };
