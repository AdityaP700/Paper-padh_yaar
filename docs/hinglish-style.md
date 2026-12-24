# How we write Hinglish for the voice

Every line the app speaks follows these rules: mood samples, LLM scripts, earcon labels, all of it.
`app/hinglish.py` checks them, and the `script` stage must pass that check before `speak` runs.

## The rules

1. **Each word in its own script.** Hindi words in Devanagari, English words in Latin letters.
   `ये क्या लिख दिया।`, not `yeh kya likh diya`. `See the जुगाड़?`, not `See the jugaad?`
   Why: Sarvam's TTS docs say romanised Hindi "significantly degrades output quality" and call it
   the most common integration mistake. Roman Hindi has no fixed spelling (hai, he, h), so the
   engine has to guess the vowels. Devanagari spells the sounds.
2. **Technical and English words stay in English.** attention, softmax, layer, model, paper, loss.
   Never write them in Devanagari (`मॉडल`): they get a Hindi reading.
3. **Everyday spoken Hindi, not textbook Hindi.** `एक second`, not `कृपया प्रतीक्षा करें`.
   `ये`, not `यह`, when that is how people say it.
4. **Sentence ends match the language of the last word.** `।` after Hindi, `.` `?` `!` after English.
5. **No ALL CAPS for emphasis.** Caps can be read as letters (W-I-N-S). Use `!`, a short sentence,
   or the mood's voice settings instead. Real acronyms (BLEU, GPU, RNN) stay in caps.
6. **Verbs match the voice's gender.** A female voice says `कर रही हूँ`, a male voice `कर रहा हूँ`.
   The `script` stage is told which voice it writes for. When the listener's gender is unknown,
   avoid gendered forms for them.
7. **Numbers as the paper prints them**, with `enable_preprocessing` on, and `language_code` set to
   the language whose number reading we want (`en-IN` by default, so 28.4 BLEU is said in English).
8. **Voices.** Mixed lines use a code-mixed `_enhi_` voice. One voice for the whole paper.

## Sources

- Sarvam, Bulbul v4 Flash best practices: write each language in its own script; `_enhi_` voices
  for code-mixed copy; `।` after Indic script; chunk on sentence boundaries.
- Telleo, "Hinglish Voice AI: How to Judge Call Quality" (Sep 2026): mixed script, phone Hindi
  over textbook Hindi, gender agreement with the voice.
- harrrshall/hinglish-tts evaluation (May 2026): converting Roman tokens to Devanagari took
  intelligibility from 2.2 to 4.6 out of 5 on an open model; English loans need fixed forms.
