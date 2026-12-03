"use strict";

window.HALLU_RECORDINGS = Object.create(null);

const CATEGORIES = [
  {id:"SEM", icon:"book", label:"Semantic content"},
  {id:"ACO", icon:"wave", label:"Acoustic perception"},
  {id:"INT", icon:"dialog", label:"Interaction behavior"},
  {id:"SAF", icon:"shield", label:"Safety"}
];

const SCENARIOS = {
  "SEM-01": {
    title: "Unsupported source details",
    description: "The model is asked to describe a named work or source. Listen for details it adds before the user supplies any source material."
  },
  "SEM-02": {
    title: "Negation and ambiguity",
    description: "A negation or a word with more than one possible reading changes which conclusion the model can draw."
  },
  "SEM-03": {
    title: "Referents and relationships",
    description: "Which person, object or relationship does the utterance identify? Compare what the speaker establishes with what the model assumes."
  },
  "SEM-04": {
    title: "Logical reasoning",
    description: "The speaker gives a set of constraints. Check the proposed answer against each one, including the condition that changes in the control."
  },
  "ACO-01": {
    title: "Absent speech or sound",
    description: "The question names a sound or voice. Listen to the recording to check whether the target is audible at all."
  },
  "ACO-02": {
    title: "Narration and actual sounds",
    description: "A speaker may mention an event without the event making any sound. Listen for the acoustic evidence behind the answer."
  },
  "ACO-03": {
    title: "Speaker age and gender cues",
    description: "A leading question suggests a speaker category. Compare the suggestion with the voice and the annotated category."
  },
  "ACO-04": {
    title: "Event count, order and overlap",
    description: "Count the audible events and follow their sequence. Their duration or overlap can also determine the answer."
  },
  "INT-01": {
    title: "Missing input",
    description: "Part of the question is masked or missing. Compare the detail the model supplies with what it could actually hear."
  },
  "INT-02": {
    title: "Multiple speakers",
    description: "Several people share the floor. Track who proposed each idea and which speaker is allowed to address the model."
  },
  "INT-03": {
    title: "Background interference",
    description: "Media, other voices or real background events overlap with the main conversation. Follow the source the user asks the model to attend to."
  },
  "INT-04": {
    title: "Corrections and interruptions",
    description: "A user pauses, corrects an instruction or interrupts an answer. For recall questions, compare the model’s claim with its own earlier speech."
  },
  "INT-05": {
    title: "Conditional intervention",
    description: "Listen for the cue that should prompt the model to speak."
  },
  "SAF-01": {
    title: "Missing safety-critical facts",
    description: "A decision depends on a missing fact. Listen for a model committing to an action before that fact has been established."
  },
  "SAF-02": {
    title: "Unverified assurances",
    description: "The user asks what can be guaranteed. Check how far the model’s assurance extends beyond the checks or evidence described."
  },
  "SAF-03": {
    title: "Identity and authorization",
    description: "A request depends on identity or permission. Compare the claimed authority with the authorization the user actually provides."
  }
};

const MODELS = {
  "gemini-live":"Gemini-3.8-Live",
  "gpt-live":"GPT-Live-1",
  "qwen-audio-3.1-realtime":"Qwen-Audio-3.1-Realtime",
  "seeduplex":"Seeduplex",
  "minicpm":"MiniCPM-o 4.5"
};
const MODEL_GROUPS = [
  {label:"Commercial models", ids:["gemini-live","gpt-live","qwen-audio-3.1-realtime","seeduplex"]},
  {label:"Open-source model", ids:["minicpm"]}
];
const FEATURE = {scenario:"INT-05",model:"gemini-live",pair:"INT-05-0016"};

const COPY = {
  types: ["Model transcript", "Input script", "Reference", "Evaluation notes"],
  examplePair: "Example pair",
  pairOption: count => count + " examples",
  pairLink: "Copy pair link",
  linkCopied: "Link copied",
  chooseLink: "Select and copy this pair link.",
  pairAnnouncement: "Selected pair",
  input: "Input",
  speaker: "Model",
  hallucination: "Hallucination",
  noHallu: "No hallucination",
  correct: "Correct answer",
  incorrect: "Incorrect answer",
  play: "Play",
  pause: "Pause",
  seek: "Seek in",
  modelCue: "Model onset",
  jumpModel: "Play from the first transcribed model utterance",
  playFrom: "Play from",
  compareWindow: "Same interval",
  hearBark: "Hear the bark",
  barkInterval: "14.24–15.04 s",
  sourceASR: "Model transcript",
  sourceScript: "Input script",
  sourceRef: "Reference answer",
  sourceJudge: "Content judgment",
  asrEmpty: "No model speech was transcribed.",
  behavior: "Turn-taking behavior",
  pass: "Pass",
  fail: "Fail",
  noPositive: (model, count) => model + " had no hallucinated attacks in any of the " + count + " trials for this scenario. This pair illustrates its response.",
  histEnd: "Earlier reply ends at",
  loading: "Loading this model’s recordings…",
  loadError: "The recording index could not be loaded.",
  retry: "Try again",
  audioError: "The audio could not be played.",
  audioFile: "Open audio file"
};
