# Requirements Document

## Introduction

Virtual Mart is a voice-first grocery store web app for seniors and people with disabilities in Canada and the USA, with emphasis on Ontario (Canada) and California (USA). Phase 1 builds the core engine for sighted shoppers with a 2D interface only. The shopper holds F to talk to the store assistant, which finds products, shows them on screen, speaks a summary, and changes the cart only after the shopper says yes. The shopper holds J to talk with friends in a voice chat room. A setup phase checks the microphone and speakers before the shopper enters the store.

Sources: PRD01 (.kiro/prd/prd01.md, decisions D1-D41), ADR001 (.kiro/adr/adr001-platform.md), ADR002 (.kiro/adr/adr002-store-assistant-human-in-the-loop.md), spike evidence in .kiro/evidence/spikes/. Each requirement cites the decision it comes from. Anything not decided there is listed under Open questions instead of being specified.

Supported platform: desktop Chrome on Windows or macOS, 16:9 screen (reviewer, 2026-11-05; supersedes PRD01 D20). Screen reader testing so far used VoiceOver on macOS; the Windows screen reader is Open question Q30.

Stack (D5): TypeScript 5.9, React 19, TanStack Router, Hono on Cloudflare Workers, `agents/voice` (Agents SDK) on Durable Objects, RealtimeKit Core SDK for the chat room (D38).

## Glossary

- **Virtual_Mart**: the whole phase 1 web app (browser pages plus Worker and Durable Objects).
- **Shopper**: the person using Virtual_Mart, including a Judge.
- **Judge**: a competition judge who signs in with a Judge_Login.
- **Judge_Login**: the login method given to judges; each login gets its own Session (D1). The method is Open question Q31.
- **Auth_Gateway**: the Worker component that checks a Judge_Login and creates Sessions.
- **Session**: one signed-in browser login with its own Store_Assistant instance and Cart, independent of every other Session (D1).
- **Rate_Limiter**: the Durable Object-based component that limits requests per Session (D1).
- **Setup_Page**: the pre-store page that runs the Microphone_Check, Hearing_Check and Speaker_Check (D30).
- **Microphone_Check**: setup step 1, confirms Chrome may use the microphone.
- **Hearing_Check**: setup step 2, confirms Virtual_Mart receives the Shopper's voice, shown with a level meter.
- **Speaker_Check**: setup step 3, confirms the Shopper hears Virtual_Mart, answered with Y or N.
- **Setup_Pass**: the record, kept for the current browser tab, that all three setup checks passed.
- **Microphone_Failure_Cause**: one of five causes found by the Microphone_Check: Chrome site block, operating system block (macOS or Windows privacy setting), prompt dismissed, no microphone, microphone in use (D30). The silent microphone cause belongs to the Hearing_Check, not the Microphone_Check.
- **Store_Page**: the main 2D store page with the product display, Cart view, Pipeline_Display and Room_Transcript.
- **Store_Assistant**: the voice agent, one Durable Object per Session, that runs speech-to-text, the Turn_Handler and text-to-speech (D11, ADR001).
- **Push_To_Talk_Controller**: the browser component that turns F and J key holds into store assistant and chat room activity (D6, D7, D22, D39).
- **VoiceOver_Quick_Nav**: a VoiceOver mode (VO-Q) where single letter keys jump around a page; while it is on, VoiceOver could take F and J before the page sees them.
- **role=application**: an ARIA attribute that tells a screen reader to pass every key to the page; the planned workaround if Quick Nav took F and J, shown unnecessary by spike 01.
- **Hold**: a continuous press of F or J lasting at least 250 ms (D22).
- **Voice_Call**: one store assistant audio session, opened for one F Hold and closed afterwards (D32).
- **Audio_Input**: the browser audio source for a Voice_Call; sends microphone audio during an F Hold and silence frames otherwise (D34).
- **Request**: everything the Shopper says during one F Hold, submitted as one turn after F is released (D36).
- **Request_Collector**: the server component that joins speech-to-text sentences received during an F Hold into one Request (D36).
- **Turn_Handler**: the server component that answers one Request, either as a Code_Turn or a Model_Turn.
- **Code_Turn**: a turn answered by code with no LLM call (yes, no, option choice, cart read-out) (ADR002).
- **Model_Turn**: a turn answered with an LLM call.
- **Primary_Model**: gemma-4-26b with hidden reasoning off (D16).
- **Fallback_Model**: glm-4.7-flash, used when the Primary_Model errors or returns no words (D16).
- **Read_Tool**: an LLM tool that only reads data: search_catalog, read_cart (ADR002).
- **Proposal_Tool**: an LLM tool that records a Pending_Proposal: propose_cart_change, propose_choice (ADR002).
- **Pending_Proposal**: a cart change or numbered choice waiting for the Shopper's answer.
- **Confirmation_Handler**: the code that handles the Shopper's answer while a Pending_Proposal exists (ADR002).
- **Cart_Reducer**: the single pure function (applyConfirmation) that computes a new Cart from a Cart, a Pending_Proposal and an utterance (ADR002).
- **Cart**: the display-only list of Products and quantities for one Session; no checkout (PRD01 section 3).
- **Catalog**: the 10 Products available in phase 1 (D8).
- **Product**: one Catalog entry with fictional house brand, name, price, unit price, coupon (if any), label warnings (if any) and nutrition data.
- **Product_Display**: the Store_Page area that shows the Products matching the current Request.
- **Speech_Rewriter**: the step that rewrites reply text into speech-friendly words just before text-to-speech (D35).
- **Pipeline_Display**: the Store_Page area that shows connection, stage, microphone level, live transcript, conversation and errors (D31).
- **Stage**: one of: recording, speech to text, assistant deciding, speaking (D31).
- **Status_Announcer**: the component that sends one short screen reader status line after each store assistant turn (D18).
- **Chat_Room**: the RealtimeKit audio-only room for Shoppers and their friends (D38).
- **Room_Controller**: the browser component that joins and leaves the Chat_Room and switches the microphone and room audio (D38, D39).
- **Room_Transcript**: the log of what people say in the Chat_Room, from RealtimeKit transcription (D40).
- **Browser_Cap**: a time limit enforced by the browser that ends a Voice_Call, Hold or Chat_Room participation (D33, ADR001).
- **Server_Cap**: a time limit enforced by the server that ends a Voice_Call or Chat_Room participation whatever the browser does (D33, D37).
- **Guided_Tour**: the optional interactive first-use walkthrough of Virtual_Mart (Requirement 16).
- **One_Shot_Timer**: a single `setTimeout` timer that fires at most once and is cleared when its call or room participation ends (D37).

## Requirements

### Requirement 1: Shared judge login and independent sessions (D1)

**User Story:** As a Judge, I want to sign in with my own judge login and get my own session, so that I can test the store without seeing other judges' carts and find my cart again when I come back.

#### Acceptance Criteria

1. WHEN a visitor enters the site password and a username of at least 7 letters or digits, THE Auth_Gateway SHALL sign the visitor in as that username and open the Setup_Page (Q31).
2. IF the site password is wrong or the username breaks the rule, THEN THE Auth_Gateway SHALL create no Session, say why in plain words, and keep the visitor on the login page; after 10 wrong passwords in 15 minutes from one IP address it SHALL refuse logins from that address for 15 minutes (Q16).
3. IF a request to the Setup_Page, Store_Page, Store_Assistant or Chat_Room token endpoint has no valid Session, THEN THE Auth_Gateway SHALL reject it and redirect to the login page.
4. THE Virtual_Mart SHALL give each Session its own Store_Assistant instance and its own Cart.
5. FOR ALL pairs of distinct Sessions A and B, a Cart change in Session A SHALL leave the Cart of Session B unchanged (isolation property).
6. IF a username exceeds 300 store assistant turns in an hour, 60 chat room joins in an hour or 2 open tabs, or the whole app exceeds 20 open tabs, THEN THE Rate_Limiter SHALL refuse the extra request with a plain message (Q1).
7. THE Virtual_Mart SHALL store the Judge_Login secrets and the Cloudflare API token in Cloudflare Secrets Store, bound to the Worker, when deployed, and in .env.local only for local development; no secret SHALL be committed to git (D21, D41; Secrets Store is in beta and open to all accounts).
8. WHEN a Shopper signs in again with the same username within 30 days, THE Virtual_Mart SHALL restore that username's Cart, allergies and conversation from its Durable Object SQLite storage together as one unit; all three SHALL share one 30-day window counted from the last sign-in, and IF any of the three cannot be restored, THEN THE Virtual_Mart SHALL restore none of them and say so in plain words (Q15; analysis 2026-11-06).
9. IF 15 usernames already exist (was 10; PRD01 D66) and a visitor enters a new username, THEN THE Auth_Gateway SHALL refuse it and say the store is full (Q31).

### Requirement 2: Setup phase microphone check (D30)

**User Story:** As a Shopper, I want the app to check that Chrome may use my microphone and tell me how to fix it if not, so that the store assistant can hear me.

#### Acceptance Criteria

1. WHEN the Setup_Page opens, THE Setup_Page SHALL run the Microphone_Check before the Hearing_Check and the Speaker_Check.
2. IF the Microphone_Check fails, THEN THE Setup_Page SHALL identify exactly one Microphone_Failure_Cause from the signal Chrome reports and show numbered fix steps for that cause: Chrome site block (permission denied), operating system block (denied by system; fix steps for both macOS and Windows), prompt dismissed (permission still prompt), no microphone (no device found), microphone in use (device not readable).
3. IF the Microphone_Check fails, THEN THE Setup_Page SHALL show an illustration drawn for Virtual_Mart (no screenshots, no third-party trademarks) next to the fix steps.
4. IF the error reported by Chrome does not match a known Microphone_Failure_Cause, THEN THE Setup_Page SHALL show the raw error text in a technical details area and generic fix steps.
5. WHILE the Microphone_Check is failing and the Setup_Page is open, THE Setup_Page SHALL re-run the Microphone_Check every 3 seconds.
6. WHEN Chrome reports a microphone permission change, THE Setup_Page SHALL re-run the Microphone_Check immediately.
7. WHEN the Microphone_Check passes, THE Setup_Page SHALL start the Hearing_Check.

### Requirement 3: Setup phase hearing and speaker checks (D30)

**User Story:** As a Shopper, I want to confirm the app hears me and I hear the app, so that I know voice shopping will work before I enter the store.

#### Acceptance Criteria

Changed by the user 2026-11-06: one recording step replaces the separate hearing and speaker checks, because hearing the playback proves both the microphone and the speakers. The shopper controls when recording starts and stops.

1. WHILE the Hearing_Check records, THE Setup_Page SHALL show a live microphone level meter and a Stop recording button.
2. WHEN the Shopper chooses Start recording, THE Setup_Page SHALL record until the Shopper chooses Stop recording, or for at most 15 seconds, and SHALL speak nothing while recording.
3. IF the recording holds less than 0.4 seconds of speech, THEN THE Setup_Page SHALL report the silent microphone cause with numbered fix steps (mute switch, wrong input device) and offer Try recording again.
4. WHEN a recording holds at least 0.4 seconds of speech, THE Setup_Page SHALL offer Play my recording, Record again, and I heard my voice: enter the store; nothing SHALL play or proceed on its own.
5. THE Setup_Page SHALL enable I heard my voice only after the recording has played to the end at least once; IF playback fails, THEN THE Setup_Page SHALL show speaker fix steps.
6. THE Setup_Page SHALL speak every instruction and every fix step as well as show it on screen, and SHALL name buttons rather than keys in its instructions.
7. WHEN the Shopper chooses I heard my voice, THE Setup_Page SHALL record a Setup_Pass that lasts only for the current page load (a reload or new visit runs setup again) and SHALL open the Store_Page.

### Requirement 4: Store page entry gate (D30)

**User Story:** As a Shopper, I want to be sent back to setup when my microphone stops working, so that I am never stuck in a store that cannot hear me.

#### Acceptance Criteria

1. IF the Store_Page opens without a Setup_Pass for the current tab, or the microphone permission is not granted, THEN THE Store_Page SHALL redirect to the Setup_Page with the reason shown.
2. IF the microphone permission changes from granted to any other state while the Store_Page is open, THEN THE Store_Page SHALL redirect to the Setup_Page with the reason shown.
3. IF a Voice_Call cannot open the microphone, THEN THE Store_Page SHALL redirect to the Setup_Page with the reason shown.

### Requirement 5: Push-to-talk keys (D6, D7, D22, D23)

**User Story:** As a Shopper, I want to hold one key for the store assistant and another for the chat room with my friends, so that I always know who hears me.

#### Acceptance Criteria

1. WHEN F has been held down continuously for 250 ms, THE Push_To_Talk_Controller SHALL start a store assistant Hold (F or J with modifier keys: Open question Q19).
2. WHEN J has been held down continuously for 250 ms, THE Push_To_Talk_Controller SHALL start a chat room Hold.
3. IF F or J is released less than 250 ms after it was pressed, THEN THE Push_To_Talk_Controller SHALL start no Hold and speak no feedback.
4. WHILE keyboard focus is in a text field, THE Push_To_Talk_Controller SHALL treat F and J as typed characters and start no Hold.
5. WHEN a store assistant Hold starts, THE Push_To_Talk_Controller SHALL speak "store assistant enabled" and send microphone audio only after that speech has finished (Q12).
6. WHEN a chat room Hold starts, THE Push_To_Talk_Controller SHALL speak "chat room enabled" and enable the microphone only after that speech has finished.
7. WHEN a Hold ends, THE Push_To_Talk_Controller SHALL stop sending microphone audio for that channel and speak "off".
8. IF the browser window loses focus during a Hold, THEN THE Push_To_Talk_Controller SHALL end the Hold as if the key were released.
9. THE Push_To_Talk_Controller SHALL keep the store assistant channel and the chat room channel separate: audio captured during an F Hold goes only to the Store_Assistant, and audio captured during a J Hold goes only to the Chat_Room.
10. FOR ALL sequences of F and J key events, at no point SHALL both Holds be active at the same time; the key held first wins and the other key does nothing until it is released (mutual exclusion property, Q8).
11. THE Push_To_Talk_Controller SHALL receive F and J presses while the macOS VoiceOver screen reader runs, with VoiceOver_Quick_Nav on or off, without adding role="application" (D7; spike 01 showed every case works; both terms are explained in the Glossary).
12. WHEN F or J is pressed with Cmd, Ctrl, Alt or Shift, THE Push_To_Talk_Controller SHALL start no Hold (Q19).
13. WHEN F is held while the Store_Assistant is speaking, THE Push_To_Talk_Controller SHALL stop the reply and start a new store assistant Hold (Q8).

### Requirement 6: Voice call lifetime and audio input (D32, D34, D36)

**User Story:** As a Shopper, I want everything I say while holding F to count as one request, so that I can pause to think without being cut off.

#### Acceptance Criteria

1. WHEN a store assistant Hold starts and no Voice_Call is open, THE Store_Page SHALL open a new Voice_Call in parallel with the spoken "store assistant enabled".
2. WHILE a Voice_Call is open, THE Audio_Input SHALL send 16 kHz audio continuously: microphone audio during an F Hold and silence frames otherwise.
3. WHILE a Voice_Call is open and no F Hold is active, THE Audio_Input SHALL report a microphone level of 0.
4. WHILE an F Hold is active, THE Request_Collector SHALL collect every speech-to-text sentence into the current Request and start no turn, whatever the length of pauses between sentences.
5. WHEN an F Hold ends and the Request_Collector holds at least 1 sentence, THE Request_Collector SHALL submit all sentences, joined in the order received, as one Request no later than 1.5 s after release.
6. IF an F Hold ends and the Request_Collector has 0 sentences 1.5 s after release, THEN THE Store_Page SHALL show that nothing was heard in the Pipeline_Display and start no turn.
7. WHEN the Voice_Call status becomes idle, THE Store_Page SHALL clear its call state so that the next F Hold opens a new Voice_Call.
8. IF a Voice_Call error occurs, THEN THE Store_Page SHALL clear its call state so that the next F Hold opens a new Voice_Call.
9. WHERE the flux push-to-talk mode is selected by URL parameter, THE Request_Collector SHALL let speech-to-text end each turn at a pause (old behaviour kept per D36).

### Requirement 7: Store assistant turn pipeline (D11, D16, D27, D35, ADR001)

**User Story:** As a Shopper, I want the store assistant to answer by voice within a few seconds, so that shopping feels like talking to a person.

#### Acceptance Criteria

1. WHEN a Request is submitted, THE Turn_Handler SHALL produce one reply, and THE Store_Assistant SHALL speak it with Deepgram Aura (speech-to-text is covered by 6.4).
2. WHEN a Model_Turn starts, THE Store_Assistant SHALL speak "Let me check." as the first sentence of the reply.
3. THE Turn_Handler SHALL call the Primary_Model with hidden reasoning off for every Model_Turn.
4. IF the Primary_Model returns an error or a reply with 0 non-whitespace characters, THEN THE Turn_Handler SHALL call the Fallback_Model once for the same Request.
5. IF both the Primary_Model and the Fallback_Model fail, THEN THE Turn_Handler SHALL speak and show a plain-language apology and leave the Cart unchanged.
6. THE Turn_Handler SHALL include the current Cart in the model context of every Model_Turn.
7. WHEN a reply is sent to text-to-speech, THE Speech_Rewriter SHALL rewrite money as "N dollars and M cents", "per lb" as "per pound", and "L" or "g" after a number as "litres" or "grams" (Q21).
8. THE Store_Page SHALL show the original reply text, unchanged by the Speech_Rewriter.
9. FOR ALL strings s, with R the Speech_Rewriter, R(R(s)) SHALL equal R(s); R(s) SHALL contain no "$" and no whole-word "lb"; if s contains no "$", "lb", or "L"/"g" after a number, R(s) SHALL equal s (idempotence, postcondition and identity properties).
10. WHEN a typical Request is submitted, THE Store_Assistant SHALL start reply audio within 3 seconds of the end of the Request, and within 5 seconds for a complex Request (D27; definition of typical vs complex: Open question Q10).
11. THE Store_Assistant SHALL report per-turn stage timings (turnmetrics) to the Store_Page for every turn.
12. IF reply audio for a Request has not started 3 seconds after the end of the Request and no acknowledgement has been spoken in that turn, THEN THE Store_Assistant SHALL speak an interim acknowledgement before the full reply (analysis 2026-11-06).

### Requirement 8: Human-in-the-loop cart (D15, D24, ADR002)

**User Story:** As a Shopper, I want the store assistant to ask me before changing my cart, so that nothing is added or removed by mistake.

#### Acceptance Criteria

1. THE Turn_Handler SHALL give the LLM only Read_Tools and Proposal_Tools.
2. WHEN the LLM calls a Proposal_Tool, THE Turn_Handler SHALL store the Pending_Proposal, end the Model_Turn, and speak a question written by code that names the Product, quantity and total price and asks "Say yes or no."
3. WHEN search_catalog returns at least 2 Products for a Request and the Request contains the full name of none of them, THE Turn_Handler SHALL store a numbered-choice Pending_Proposal listing those Products, even if the LLM proposed a single Product (ambiguity guard).
4. WHILE a Pending_Proposal exists, THE Confirmation_Handler SHALL ask the model to classify the next Request as yes, no, an option number or unclear; the Cart SHALL still change only through the Cart_Reducer (Q20).
5. WHILE a cart change is pending, WHEN the Shopper says yes, THE Confirmation_Handler SHALL apply the change through the Cart_Reducer and speak the new Cart total.
6. WHILE a cart change is pending, WHEN the Shopper says no, THE Confirmation_Handler SHALL cancel the Pending_Proposal and leave the Cart unchanged.
7. WHILE a numbered choice is pending, WHEN the Shopper names an option number, THE Confirmation_Handler SHALL replace the choice with a yes/no Pending_Proposal for that option.
8. IF a Pending_Proposal exists and the answer is unclear, THEN THE Confirmation_Handler SHALL repeat the question; after 2 unclear answers it SHALL cancel the Pending_Proposal and say the Cart is unchanged (Q23).
9. IF the Shopper says yes, no Pending_Proposal exists, and the previous turn's search returned at least 2 Products, THEN THE Turn_Handler SHALL offer those Products as numbered options (PRD01 checklist, spike 02b attempt 5).
10. THE Virtual_Mart SHALL change the Cart only through the Cart_Reducer.
11. FOR ALL Carts c, Pending_Proposals p (including none) and utterances u: if p is a cart change and u is yes, the Cart_Reducer SHALL return c with exactly p's change applied; in every other case the Cart_Reducer SHALL return c unchanged. After a yes or a no, no Pending_Proposal SHALL remain (core safety property).
12. FOR ALL sequences of Cart_Reducer calls starting from an empty Cart, every line SHALL reference a Catalog Product and have an integer quantity of at least 1, and the Cart total SHALL equal the sum of Catalog price times quantity (invariant property; money representation, maximum quantity and duplicate lines: Open question Q22).
13. WHEN the Shopper asks what is in the Cart, THE Turn_Handler SHALL answer with a Code_Turn read from the stored Cart (Q11).
14. THE Store_Page SHALL show the Cart as a display-only list with Product, quantity, line price and total, with no checkout.

### Requirement 9: Catalog and product display (D8, D28, PRD01 section 3)

**User Story:** As a Shopper, I want to see the matching products on screen while the assistant speaks, so that I can check prices, coupons and warnings myself.

#### Acceptance Criteria

1. THE Catalog SHALL contain exactly 10 Products with fictional house brands and prices set by Virtual_Mart.
2. THE Catalog SHALL take nutrition and allergen data from the Canadian Nutrient File only and SHALL be stored in Cloudflare D1 (Q4, Q9).
3. THE Store_Page SHALL show the attribution line required by the Open Government Licence - Canada for Canadian Nutrient File data.
4. WHEN search_catalog returns 1 or more Products for a Request, THE Product_Display SHALL show each with name, brand, price, unit price, and coupon and label warnings where present, before reply audio starts; WHILE any of these fields is not yet shown, THE Store_Page SHALL hold the reply audio (analysis 2026-11-06).
5. WHEN a Request names products, THE Store_Assistant SHALL speak a summary covering price, unit price, coupon and label warnings of the matching Products (summary when more than 3 Products match: Open question Q24).
6. IF search_catalog returns 0 Products for a Request that names a product, THEN THE Store_Assistant SHALL say Virtual_Mart does not carry it, and no Pending_Proposal SHALL be created.
7. FOR ALL Requests and model outputs, every Product in the Product_Display or in a Pending_Proposal SHALL match a Catalog entry with the same name, brand, price and unit price, and every total in a code-written question SHALL equal Catalog price times quantity (no invented products or prices property).
8. IF the LLM reply contains no words after a search, THEN THE Turn_Handler SHALL speak the facts from the last search result (empty-reply guard, ADR002).
9. THE Virtual_Mart SHALL record the licence of every dataset, asset and dependency before use (steering).

### Requirement 10: Chat room (voice) (D38, D39, D40)

**User Story:** As a Shopper, I want to talk with friends in a chat room while I shop, so that grocery shopping is social again.

#### Acceptance Criteria

1. THE Room_Controller SHALL use the RealtimeKit Core SDK and, from the UI kit, only the official rtk-participants-audio component for playback.
2. THE Chat_Room SHALL use an audio-only preset (view type AUDIO_ROOM, no video, no screen share).
3. THE Virtual_Mart SHALL mint Chat_Room join tokens on the server only.
4. WHILE a chat room Hold is active and no store assistant Hold is active and the Store_Assistant is not speaking, THE Room_Controller SHALL keep the microphone and every remote audio track enabled, enabling the microphone only after "chat room enabled" has finished.
5. WHILE no chat room Hold is active, THE Room_Controller SHALL disable the Shopper's microphone and disable every remote audio track.
6. WHILE a store assistant Hold is active or the Store_Assistant is speaking, THE Room_Controller SHALL keep the microphone and every remote audio track disabled.
7. THE Room_Controller SHALL start a microphone enable or disable call only after the previous call has finished, and each call SHALL target the J state at the moment the call starts.
8. FOR ALL sequences of J press and release events, WHEN the microphone call queue becomes empty, the microphone enabled state SHALL equal J Hold active (convergence property).
9. WHILE the Shopper is in the Chat_Room, THE Store_Page SHALL show the Room_Transcript from RealtimeKit transcription.
10. WHEN a participant joins or leaves the Chat_Room, THE Store_Page SHALL add it to the chat log and SHALL NOT announce it by voice (Q26).
11. THE Virtual_Mart SHALL put every signed-in Shopper into one default Chat_Room; no invite code is needed (Q2).
12. IF the Chat_Room already has 10 participants, THEN THE Virtual_Mart SHALL refuse the join and show and speak that the room is full (Q3).
13. THE Virtual_Mart SHALL admit Chat_Room joins one at a time, so the participant count never exceeds 10, also when several join requests arrive at the same moment (analysis 2026-11-06).

### Requirement 11: Visible pipeline and plain-language errors (D31)

**User Story:** As a Shopper, I want to see what the store assistant is doing at every moment, so that I know whether to wait, talk again or fix something.

#### Acceptance Criteria

1. THE Pipeline_Display SHALL show the connection state at all times while the Store_Page is open (states shown: Open question Q25).
2. WHILE a turn is in progress, THE Pipeline_Display SHALL show the current Stage as text and mark the active step with border, weight and an arrow in addition to colour.
3. WHILE an F Hold is active, THE Pipeline_Display SHALL show the live microphone level and the live interim transcript.
4. WHEN a turn ends, THE Pipeline_Display SHALL add the Shopper's words and the store assistant's reply to the conversation list.
5. WHEN any Voice_Call, Chat_Room or server error occurs, THE Pipeline_Display SHALL show the error in plain words with a next step for the Shopper (wording per error type: Open question Q25).
6. IF an F Hold starts while the Store_Assistant connection is not open, THEN THE Store_Page SHALL speak and show that the store is still connecting and open no Voice_Call.

### Requirement 12: Accessibility (steering, D18, D20)

**User Story:** As a Shopper who uses the keyboard or a screen reader, I want every part of the store to work without a mouse, so that I can shop on my own.

#### Acceptance Criteria

1. THE Virtual_Mart SHALL make every control on the login page, Setup_Page and Store_Page operable with the keyboard alone.
2. THE Virtual_Mart SHALL use semantic HTML with accessible names for every control, heading and region.
3. THE Virtual_Mart SHALL convey every state (Stage, check result, error, Cart change) by text or shape in addition to colour.
4. THE Virtual_Mart SHALL use text and control colours with a contrast ratio of at least 4.5:1 against their background (WCAG 2.1 AA; non-text contrast: Open question Q29).
5. WHILE an F Hold is active or the Store_Assistant is speaking, THE Status_Announcer SHALL send nothing to the screen reader and SHALL keep only the latest Stage change; WHEN that quiet period ends, THE Status_Announcer SHALL announce the kept Stage change once (Q12, changed by the user 2026-11-06 after requirements analysis).
6. WHEN reply audio of a store assistant turn ends, THE Status_Announcer SHALL send exactly one status line with the kept Stage change (criterion 5) followed by the Cart item count and total.
7. WHERE the Cart is shown, THE Store_Page SHALL let the Shopper move through Cart lines with the arrow keys (D7).

### Requirement 13: Cost caps on voice calls (D33)

**User Story:** As the operator, I want every voice call to end on its own, so that a forgotten tab cannot run up a bill.

#### Acceptance Criteria

1. WHEN an F Hold reaches 30 seconds, THE Push_To_Talk_Controller SHALL end the Hold as if F were released.
2. WHEN 15 seconds pass after an F release and no turn result (reply text) has arrived, THE Store_Page SHALL end the Voice_Call.
3. WHEN 20 s pass after a turn's reply audio ends with no new F Hold, THE Store_Page SHALL end the Voice_Call.
4. WHEN a Voice_Call has been open for 120 seconds, THE Store_Page SHALL end the Voice_Call.
5. WHEN the page visibility becomes hidden, THE Store_Page SHALL end any open Voice_Call and any active Hold.
6. WHEN a Voice_Call has been open for 150 seconds, THE Store_Assistant SHALL end the Voice_Call on the server, whatever the browser does (Server_Cap).
7. FOR ALL sequences of browser events, including none after open (tab closed, network lost), every Voice_Call SHALL end on the server no later than 150 s after the server opened it (bounded call property; timing tolerance: Open question Q27).

### Requirement 14: Cost caps on the chat room (ADR001, D37)

**User Story:** As the operator, I want every chat room session to end on its own, so that room minutes cannot bill without limit.

#### Acceptance Criteria

1. WHEN a J Hold reaches 10 minutes, THE Push_To_Talk_Controller SHALL end the Hold as if J were released (was 30 seconds; changed by the user 2026-11-07, PRD01 D64).
2. WHEN 10 minutes pass after joining the Chat_Room or after the last J Hold ended, with no J Hold since then, THE Room_Controller SHALL leave the Chat_Room.
3. WHEN a Shopper has been in the Chat_Room for 20 minutes, THE Room_Controller SHALL leave the Chat_Room (Q5).
4. WHEN the Store_Page is unloaded, THE Room_Controller SHALL leave the Chat_Room.
5. THE Virtual_Mart SHALL end Chat_Room participation on the server 20 minutes after the join token is issued, with one one-shot timer per participant (Q5).
6. WHEN the Room_Controller leaves because of a cap, THE Store_Page SHALL show and speak the reason and how to rejoin.
7. IF the server ends Chat_Room participation (criterion 5) before or at the same time as the Room_Controller cap (criterion 3), THEN THE Room_Controller SHALL treat it as its own cap leave and THE Store_Page SHALL show and speak the reason and how to rejoin (analysis 2026-11-06).

### Requirement 15: Durable Object cost safety (D37 WARNING)

**User Story:** As the operator, I want every Durable Object to go idle when nobody uses it, so that there are no bill shocks.

#### Acceptance Criteria

1. THE Virtual_Mart SHALL use only One_Shot_Timers in Durable Objects: no `setInterval`, no self-rescheduling alarms, and no retry loops without a fixed maximum number of attempts.
2. WHEN a Voice_Call ends for any reason (release cap, Browser_Cap, Server_Cap, error), THE Store_Assistant SHALL clear every One_Shot_Timer for that call and its Request_Collector and release keepAlive.
3. FOR ALL sequences of call start, Request, F release and call end events, WHEN no Voice_Call is open, THE Store_Assistant SHALL have 0 pending One_Shot_Timers and no active keepAlive (no leaked timers property).
4. THE Virtual_Mart SHALL bound every path that keeps a Durable Object awake (keepAlive, open Voice_Call, Chat_Room) by a Server_Cap.
5. THE Virtual_Mart SHALL close any Store_Assistant connection that has been open 1 hour, and THE Store_Page SHALL close its connection when the tab is hidden or the computer sleeps; state stays in Durable Object SQLite for the next visit (Q7).
6. IF a model or network call fails, THEN THE Virtual_Mart SHALL retry at most N times (N: Open question Q28), then report the error in the Pipeline_Display.
7. WHEN a Room_Transcript is 1 day old, THE Virtual_Mart SHALL delete it (Q6).
8. THE Virtual_Mart SHALL NOT let pending I/O keep a Durable Object in memory after its client is gone (compatibility flag `durable_object_io_tasks_do_not_prevent_eviction`, PRD01 D59).
9. WHEN a Store_Page has had no key press or click for 30 minutes, THE Store_Page SHALL disconnect and say how to come back, and THE Store_Assistant SHALL close any connection with no use for 30 minutes as a backstop (PRD01 D62).

### Requirement 16: Guided first-use tour (reviewer request, 2026-11-05)

DROPPED 2026-11-07 (user: "drop it"; PRD01 D61). Kept for the record; not built.


**User Story:** As a first-time Shopper, I want a short interactive walkthrough of the store, so that I know how to talk to the store assistant and the chat room before I shop.

#### Acceptance Criteria


1. WHEN all setup checks pass for the first time in a Session, THE Setup_Page SHALL offer the Guided_Tour before the first entry to the Store_Page.
2. THE Guided_Tour SHALL walk the Shopper, one step at a time, through holding F for the store assistant, holding J for the Chat_Room, and hearing the Cart read out.
3. THE Guided_Tour SHALL speak every step as well as show it on screen.
4. THE Guided_Tour SHALL be operable with the keyboard alone, including moving to the next step.
5. WHEN the Shopper presses the skip key, THE Guided_Tour SHALL end and open the Store_Page (keys: Open question Q32).
6. WHERE the Store_Page is open, THE Store_Page SHALL let the Shopper replay the Guided_Tour.
7. WHILE the Guided_Tour runs, THE Virtual_Mart SHALL make no Cart change (live or simulated calls: Open question Q33).
8. THE Guided_Tour SHALL be built entirely in Virtual_Mart code, with no third-party tour library or service (Q34, decided; analysis 2026-11-06).


### Requirement 17: Allergy profile (user decision Q13, 2026-11-05)

**User Story:** As a Shopper with allergies, I want the store assistant to know my allergies and warn me, so that I never add something unsafe by mistake.

#### Acceptance Criteria

1. WHEN a Shopper first talks to the Store_Assistant and has no saved allergy answer, THE Store_Assistant SHALL ask which allergies the Shopper has before answering product questions.
2. WHEN the Shopper names allergies, THE Store_Assistant SHALL save them in the Durable Object SQLite storage of that Shopper and repeat them back for a yes or no confirmation.
3. WHEN a Product whose allergens match a saved allergy is shown, spoken or proposed, THE Store_Assistant SHALL name the allergen in a warning before any yes or no question.
4. FOR ALL Products and saved allergy lists, a Product whose allergens include a saved allergy SHALL never be proposed without that warning (allergy warning property).
5. WHEN the Shopper asks to change their allergies, THE Store_Assistant SHALL update the saved list after a yes or no confirmation.
6. WHILE an allergy change waits for the Shopper's yes or no, THE Store_Assistant SHALL use the previously saved allergy list for every warning (analysis 2026-11-06).


## Notes

- Release process (D37 rule 5): after every deploy, check Durable Object duration in the GraphQL analytics (`durableObjectsPeriodicGroups`) and record it in .kiro/evidence. This is an operator step, not a system behaviour, so it is not written as an acceptance criterion.
- Competition constraint quoted from scratchpad/hard-rules.md: the video "must not include third party trademarks, or copyrighted music or other material unless the Entrant has permission". PRD01 section 2 extends this to fictional house brands in the whole app (Requirement 9.1).
- Spike code (.spikes/store-assistant-voice, .spikes/friends-room) may be promoted after review; origin is recorded in .kiro/evidence (D19).

## Out of scope

- 3D store, waypoint navigation, shelves, R3F (phase 3).
- Blind mode: fully hands-free guided voice navigation (phase 2).
- Delivery and fee splitting.
- Riddles and coupons game.
- Employee training.
- Real checkout and payment (the Cart is display-only).
- Speech-to-speech models, including Amazon Nova Sonic (pending after MVP, D26).
- AWS cost comparison and migration (postponed, D4, D11).
- Halloween decor (D2).
- Microphone device choice inside the app (OPEN in PRD01 checklist; VoiceClient uses the default microphone).
- Browsers other than desktop Chrome, and mobile devices (Chrome on Windows and macOS is in scope).

## Open questions


Each question below was answered by the user on 2026-11-05; the decision follows each question. Each one explains what it means, gives a real example, lists options, and gives the agent's recommendation. Acceptance criteria that depend on a question point to it by number (for example "Open question Q31"). The criteria above are updated to match the decisions.

### Q1: Rate limits for judge logins


**What it means:** how much one login may use before the server says "slow down". This protects the AI bill if a login leaks.

**Example:** admin03's password ends up in a public post. A script opens 1,000 store assistant turns an hour. At about $0.004 a turn that is $4 an hour, around the clock, until someone notices.

**Options:** (a) per login: 60 store assistant turns an hour, 10 chat room joins an hour, 2 open tabs at once; (b) per IP address instead of per login; (c) no limit, rely on cost caps only.

**Recommendation:** (a). A judge testing for 30 minutes uses about 20 turns, so 60 an hour never gets in the way, and the worst case is about $0.24 an hour per leaked login.

**Decision (user, 2026-11-05):** Be generous; blocking a judge could cost the competition. At most 20 people at once. Limits per username: 300 store assistant turns an hour, 60 chat room joins an hour, 2 open tabs; whole app: 20 open tabs. A judge testing hard uses about 40 turns an hour, so they never hit a limit.

### Q2: How a Shopper invites friends to the Chat_Room


**What it means:** the way a second person gets into the same chat room.

**Example:** Margaret is signed in as admin01 and wants Ruth to join her chat room. Ruth is at home on her own laptop.

**Options:** (a) Margaret presses a key, the store shows a room code like "TOMATO-42"; Ruth signs in with her own login and types the code; (b) Margaret copies an invite link; anyone with the link can join without signing in; (c) all judge logins share one fixed room.

**Recommendation:** (a). Only signed-in people can join, so a forwarded link cannot let strangers run up chat room minutes. For the demo video, two judge logins on two laptops show it working.

**Decision (user, 2026-11-05):** One default chat room that every signed-in user joins. No invite codes.

### Q3: Maximum Chat_Room size


**What it means:** how many people can be in one chat room at the same time.

**Example:** with 5 people in a room for 30 minutes, room audio costs 5 x 30 x $0.0005 = $0.075. Transcription (D40) costs more: if each person talks 5 minutes, 25 talking minutes x about $0.009 = about $0.23. A 20-person room would cost four times as much and is hard to follow by voice.

**Options:** (a) 5 people (matches the early notes); (b) 3 people; (c) no limit.

**Recommendation:** (a) 5. The 6th person hears "This chat room is full".

**Decision (user, 2026-11-05):** At most 10 people in the chat room at once. The 11th person sees and hears a warning that the room is full.

### Q4: USDA FoodData Central licence


**What it means:** whether we may use USDA nutrition data. The rules say we must be "authorized to use" any third-party data. A secondary source says it is CC0 (public domain), but the USDA site (fdc.nal.usda.gov) did not load for the agent or the user on 2026-11-05, so we cannot show proof.

**Example:** we want calories and sugar for "Maple Ridge Honey Almond Granola". The Canadian Nutrient File has granola under the Open Government Licence - Canada (confirmed from open.canada.ca), which only needs one attribution line.

**Options:** (a) Canadian Nutrient File only; (b) wait for the USDA site and add USDA later; (c) use USDA now on the strength of the secondary source.

**Recommendation:** (a). Its licence is proven, it covers common groceries, and Health Canada says much of it comes from USDA data anyway.

**Decision (user, 2026-11-05):** Canadian Nutrient File only. Record in .kiro/evidence how the open data helped the project and helps shoppers (real nutrition and allergen facts).

### Q5: Chat_Room server-side cap


**What it means:** browser caps (30 s hold, 10 min idle, 30 min max) only work while the page runs. We also need a limit the server enforces.

**Example:** Ruth is in the chat room and closes her laptop lid. The page freezes, so its 30-minute timer never fires, and RealtimeKit may keep counting her as a participant until it detects the lost connection.

**Options:** (a) when the server creates Ruth's join token, it also sets one one-shot timer for 30 minutes that removes her from the room through the RealtimeKit API (one timer, no loop, D37); (b) give join tokens a short expiry, if RealtimeKit supports it (not yet checked); (c) rely on RealtimeKit's own disconnect detection.

**Recommendation:** (a), and check (b) in the design. The exact RealtimeKit "remove participant" call must be confirmed in its docs first.

**Decision (user, 2026-11-05):** Both (a) a one-shot server timer that removes the participant and (b) checking whether join tokens can expire. Room limit cut from 30 to 20 minutes.

### Q6: Room_Transcript storage, retention and cost


**What it means:** where the chat room log is kept, for how long, who can read it, and what transcription costs.

**Example:** in the chat room Ruth says "Bring the groceries to 12 Elm Street." That sentence is now in the transcript. If we keep transcripts forever and anyone with a room code can read them, Ruth's address is exposed.

**Options:** (a) keep each transcript in that room's own storage for 7 days, readable only by people who were in the room, then delete it; (b) keep only while the room is open; (c) keep forever.

**Recommendation:** (a). Also measure the real cost per talking minute, and whether time with the mic off is billed, before the judge release.

**Decision (user, 2026-11-05):** Keep each transcript 1 day, then delete. Measure cost with the mic off. Close chat room and Durable Object connections cleanly so nothing bills by surprise.

### Q7: How to prove an idle Store_Page lets its Durable Object sleep


**What it means:** D37 says an open but unused page must not keep its Durable Object awake and billing. We believe the Agents SDK lets the WebSocket sleep (hibernate), but have not proven it.

**Example:** a judge leaves the store tab open overnight (8 hours). If the Durable Object stays awake, that is 8 h x 128 MB, about 3,600 GB-s. That is small (about $0.05), but 50 judges times several nights adds up and breaks the "no surprises" rule.

**Options:** (a) open one store tab, leave it idle for 1 hour, then read that hour's Durable Object duration from Cloudflare's analytics API; near zero means it sleeps; (b) read the Agents SDK source only; (c) skip.

**Recommendation:** (a), as one task in the build.

**Decision (user, 2026-11-05):** No connection to a Durable Object stays open more than 1 hour. The page closes its connection when the computer sleeps or the tab is hidden, and the server closes any connection open for 1 hour. Cart, allergies and conversation live in the user's Durable Object SQLite, so the next visit resumes from there.

### Q8: What happens when the second key is pressed


**What it means:** F and J must never be active together (D39), but we have not said what to do when someone presses the other key anyway.

**Examples:** (1) Margaret is holding F, asking about tomatoes, and her finger also presses J. (2) The store assistant is reading a long answer and Margaret holds F to say "stop, I meant cherry tomatoes".

**Options for (1):** (a) ignore J until F is released; (b) end the F request and switch to the chat room.

**Options for (2):** (a) holding F stops the reply and starts a new request (like interrupting a person); (b) F is ignored until the reply ends.

**Recommendation:** (1)(a), because the store assistant has priority (D39). (2)(a), because waiting through a wrong answer is frustrating, especially for seniors.

**Decision (user, 2026-11-05):** The key held first wins. The other key does nothing until it is released. Holding F while the store assistant is speaking stops the reply and starts a new request. No combined use, by design.

### Q9: Where the Catalog is stored and how it is searched


**What it means:** whether the 10 products live in a code file, a Cloudflare D1 database, or Neon Postgres, and what does the matching.

**Example:** "do you have oat milk" must find "Lakeview Oat Beverage". In spike 02 a simple keyword match in code did this in 0.02-0.16 ms. A database adds a network round trip (milliseconds) and setup work, but makes it easy to grow to 1,000 products later.

**Options:** (a) a typed data file in the repo, searched in code; (b) Cloudflare D1; (c) Neon Postgres with full-text search.

**Recommendation:** (a) for phase 1. 10 items do not need a database, and moving to D1 later is a small change behind one search function.

**Decision (user, 2026-11-05):** Catalog in Cloudflare D1 to start, Neon later if needed.

### Q10: What counts as a typical or complex Request, and what "first audio" means


**What it means:** D27 says replies start within 3 s (typical) or 5 s (complex). We need a test-ready definition.

**Examples:** typical: "Do you have tomatoes?" (one product search). Complex: "I need a nut-free breakfast for two people under ten dollars" (several products, a filter, a comparison). Also: in spike 02b the spoken "Let me check" started 0.66 s after release, but the actual answer came about 2 s later. If "first audio" means the filler, we always pass; if it means the answer, the target is harder.

**Options:** (a) two targets: filler within 1 s, answer within 3 s (typical) or 5 s (complex); (b) count the filler only; (c) count the answer only.

**Recommendation:** (a). A request is complex if it names more than one product or a condition (price, allergy, diet).

**Decision (user, 2026-11-05):** Accepted: filler within 1 s; answer within 3 s (one product) or 5 s (several products or a condition).

### Q11: Answer "what's in my cart?" with code instead of the LLM


**What it means:** some questions have one exact answer that code can give without asking the model.

**Example:** in spike 02b "What's in my cart?" took 3.4 s with the model, the slowest turn. Code would answer in about 0.3 s, read straight from the cart: "You have 2 Sunny Farm Roma Tomatoes, 6 dollars and 98 cents. Total 6 dollars and 98 cents." It can never misread the cart.

**Risk:** people ask in many ways ("how much have I spent?", "read me my list"). Code only catches phrases we list; anything else still goes to the model, which also has the cart in context.

**Recommendation:** answer in code for a short list of clear phrases, and let the model handle the rest.

**Decision (user, 2026-11-05):** Use the more accurate option: cart questions are answered by code from the stored cart.

### Q12: Screen reader silence (D18) versus the spoken stage line (D31)


**What it means:** two earlier decisions clash. D18: send nothing to the screen reader while F is held or the store assistant speaks. D31: the stage line ("Recording", "Assistant deciding", "Speaking") is marked so screen readers announce it.

**Example:** Margaret uses VoiceOver. She holds F and starts talking; VoiceOver says "Recording" over her, and the microphone picks it up. Then the store assistant answers and VoiceOver says "Speaking" over the answer.

**Options:** (a) D18 wins: the stage line is shown on screen but not announced; after the turn, one status line ("Cart: 1 item, 4 dollars 99") is announced; (b) D31 wins: announce every stage; (c) announce stages only when no voice is active.

**Recommendation:** (a). Spoken cues ("assistant on", "off") already tell her what is happening.

**Decision (user, 2026-11-05):** No stage announcements; the stage display is a debugging aid. Holding F speaks "store assistant enabled"; from then until F is released and the reply ends, only the store assistant speaks.

### Q13: Which 10 products are in the Catalog


**What it means:** the actual shelf for phase 1, with fictional house brands, and which items carry coupons and label warnings so the demo shows every feature.

**Proposal:** Sunny Farm Roma Tomatoes (coupon), Sunny Farm Cherry Tomatoes, Lakeview Oat Beverage, Lakeview 2% Milk (contains milk), Maple Ridge Honey Almond Granola (tree nuts, high sugar), Hearth Whole Wheat Bread (contains wheat), Northfield Large Eggs (contains egg), Pantry Smooth Peanut Butter (peanuts, coupon), Harbour Chicken Noodle Soup (high sodium), Orchard Bananas.

**Why this mix:** two tomatoes force the "Option 1 or 2?" question; granola, peanut butter and soup show allergy, sugar and sodium warnings; two coupons show discounts. Every item must exist in the Canadian Nutrient File.

**Recommendation:** approve this list or swap items.

**Decision (user, 2026-11-05):** Pick products where allergen facts matter: dairy, gluten, peanut, tree nuts, egg, soy. The store assistant asks about allergies first, saves them, and warns whenever a product conflicts (Requirement 17).

### Q14: Remove and change-quantity requests in phase 1


**What it means:** besides adding, can the Shopper take items out or change how many?

**Example:** Margaret has 2 Roma tomatoes and says "make it three" or "take out the tomatoes". Both need the same yes/no confirmation as adding.

**Evidence:** spike 02b already handled "Take the tomatoes out of my cart" -> "Remove Sunny Farm Roma Tomatoes from your cart? Say yes or no." -> "yes" -> removed.

**Options:** (a) add, remove and change quantity in phase 1; (b) add only.

**Recommendation:** (a). The code exists and a cart you cannot fix is frustrating.

**Decision (user, 2026-11-05):** Yes: add, remove and change quantity, each confirmed.

### Q15: How long a judge stays signed in, and signing out


**What it means:** judging runs from 2026-12-16 to 2027-01-29 (hard-rules.md), so a judge may come back days later.

**Example:** admin02 tests on Monday, closes Chrome, and returns on Thursday. If the sign-in lasts 1 hour, they must sign in again (fine, but one more step). If it lasts 30 days, they go straight to setup and find their cart.

**Options:** (a) stay signed in 30 days, with a visible "Sign out" button; (b) 24 hours; (c) until the browser closes.

**Recommendation:** (a). It fits the 6-week judging period, and sign-out lets a judge hand the laptop to someone else.

**Decision (user, 2026-11-05):** Keep each user's cart and history 30 days in their Durable Object SQLite and resume a day later. Cost is about zero: 10 users x about 100 KB = 1 MB of the 5 GB included on the paid plan; an idle Durable Object has no compute charge.

### Q16: Limiting failed login attempts


**What it means:** stopping someone from guessing passwords over and over.

**Example:** a bot tries admin01 with "kiro01", "kiro02", "password" ... thousands of times. With simple passwords like kiro01 (Q31 option a), guessing is easy unless attempts are limited.

**Options:** (a) after 5 wrong attempts from one IP address in 15 minutes, refuse logins from that address for 15 minutes, with the message "Too many attempts. Try again in 15 minutes."; (b) lock the account itself (a bot could lock real judges out); (c) no limit.

**Recommendation:** (a). It also argues for passwords less guessable than "kiro01".

**Decision (user, 2026-11-05):** 10 wrong attempts in 15 minutes, then a 15-minute wait.

### Q17: How a failed hearing or speaker check is repeated


**What it means:** after "we can't hear you" or "you can't hear us", how does the Shopper try again?

**Example:** Margaret's headset mute switch is on, so the hearing check fails. She flips the switch. Should the page notice and continue by itself, or wait for her to press a key?

**Options:** (a) press Enter to try again (the spike page does this), and the page also speaks "Press Enter to try again"; (b) retry automatically every few seconds (works for the microphone permission, but for hearing it would keep asking her to talk); (c) both.

**Recommendation:** (a) for the hearing and speaker checks. Permission problems keep the automatic 3-second re-check (2.5).

**Decision (user, 2026-11-05):** Wait for the Shopper to press Enter.

### Q18: Speaker check with no answer or a wrong key


**What it means:** the speaker check asks "Can you hear me? Press Y or N." What if nothing happens?

**Example:** Margaret's speakers are muted, so she never hears the question. She sits waiting and presses nothing. Silence is itself the sign the check failed.

**Options:** (a) after 10 seconds with no Y or N, treat it as "not heard": show the speaker fix steps on screen and replay the question; other keys are ignored; (b) wait forever; (c) treat any key as yes.

**Recommendation:** (a).

**Decision (user, 2026-11-05):** Option (a): 10 s without Y or N counts as not heard.

### Q19: F or J pressed together with Cmd, Ctrl or Option


**What it means:** Chrome already uses some of these combinations.

**Example:** Margaret presses Cmd-F (Ctrl-F on Windows) to search the page; Chrome opens its find bar. Cmd-J (Ctrl-J) opens Downloads. If we also started the store assistant, the mic would open by surprise.

**Options:** (a) ignore F and J while Cmd, Ctrl, Option/Alt or Shift is held; (b) treat them like plain F and J.

**Recommendation:** (a). The spike code already does this for Cmd, Ctrl and Alt; adding Shift is the only change.

**Decision (user, 2026-11-05):** Only a single key. F or J with Cmd, Ctrl, Alt or Shift does nothing.

### Q20: Which spoken words count as yes, no and option numbers


**What it means:** when a question is waiting, code (not the model) decides what the answer means (ADR002), so we need word lists.

**Examples:** yes: "yes", "yeah", "yep", "sure", "okay", "go ahead". No: "no", "nope", "cancel", "never mind". Options: "one", "the first one", "number two", "option 2". Hard cases: "yes, but make it three" (yes plus a change) and "no, the other one" (no plus a choice).

**Options:** (a) fixed word lists; anything else, including the hard cases, gets "Sorry, I need a yes or no" and the question repeats; (b) let the model interpret the answer (faster for hard cases, but the model can then change the cart's meaning).

**Recommendation:** (a). Accuracy first (D12); a re-asked question is safer than a wrong cart change.

**Decision (user, 2026-11-05):** Let the model decide what the answer means (yes, no, an option, or unclear). The cart still changes only in code, after the model says yes.

### Q21: How money and units sound when spoken


**What it means:** the exact words the Speech_Rewriter produces.

**Example:** "$3.49 per lb" can be spoken as "3 dollars and 49 cents a pound" (what the spike does now) or "three forty-nine a pound" (how a person at a till might say it). "1.89 L" becomes "1.89 litres"; "500 g" becomes "500 grams".

**Options:** (a) the full form, as now; (b) the short "three forty-nine" form.

**Recommendation:** (a). It is clearer for seniors and for people who cannot see the price, and the user heard it working in spike 02b.

**Decision (user, 2026-11-05):** Full form with "per": "3 dollars and 49 cents per pound".

### Q22: Money in cents, maximum quantity, repeated items


**What it means:** three small cart rules that affect correctness.

**Examples:** (1) Money: computers store 0.1 + 0.2 as 0.30000000000000004, so a total could show $6.9799999. Storing whole cents (349 instead of 3.49) avoids this. (2) Maximum: "add 500 eggs" is almost certainly a mishearing. (3) Repeats: Margaret adds 2 Roma tomatoes, then later adds 1 more. Is that one line of 3, or two lines?

**Options and recommendation:** money in whole cents (the spike already does this); maximum 20 per line (the spike's current limit), with a spoken "The most I can add is 20"; repeats merge into one line (the spike already does this).

**Decision (user, 2026-11-05):** Money in whole cents (never more than two decimals). Same product merges into one line. At most 20 per line.

### Q23: How many times an unclear answer is re-asked


**What it means:** if the answer to "Say yes or no" is unclear, the question repeats (8.8). Without a limit it could repeat forever.

**Example:** Margaret is in a noisy kitchen. Speech-to-text keeps hearing "huh" and "what". Each time the assistant repeats "Add 2 of Sunny Farm Roma Tomatoes? Say yes or no." After the third time this is annoying and she may give up.

**Options:** (a) after 2 unclear answers, cancel the question: "I have not changed your cart. Hold F when you are ready."; (b) no limit.

**Recommendation:** (a).

**Decision (user, 2026-11-05):** Option (a): after 2 unclear answers, cancel and say the cart is unchanged.

### Q24: What is spoken when many products match


**What it means:** reading every match aloud gets long.

**Example:** "What do you have for breakfast?" could match 6 of the 10 products (granola, eggs, bread, milk, oat beverage, bananas). Reading name, price, unit price, coupon and warnings for all 6 takes about 40 seconds.

**Options:** (a) speak the first 3 and say "and 3 more on screen; say 'more' to hear them"; numbered options are offered for at most 4 products; (b) speak all of them; (c) speak only names, details on screen.

**Recommendation:** (a). Warnings are always spoken for any product that is read out.

**Decision (user, 2026-11-05):** Speak 3, show the rest, and ask "Would you like to hear more?".

### Q25: Connection states and error wording


**What it means:** the exact connection states shown on screen, and a plain sentence plus next step for each error.

**Example:** in spike 02b the page showed the raw library message "Speech recognition connection was lost". A senior does not know what to do with that. Better: "I lost my connection to hear you. Hold F to try again."

**Proposal:** states: Connecting, Connected, Reconnecting, Offline. Error table (written in the design): one row per known error (speech-to-text lost, microphone taken away, model failed, chat room full, chat room ended by a cap), each with the sentence shown and spoken and the next step.

**Recommendation:** approve this approach; the full table goes into the design.

**Decision (user, 2026-11-05):** Accepted; the error table goes in the design.

### Q26: How "Ruth joined" and "Ruth left" are announced


**What it means:** chat room arrivals and departures must be announced, but not over other speech.

**Example:** the store assistant is reading out granola warnings when Ruth joins the chat room. If "Ruth joined" is spoken right away, Margaret misses part of the allergy warning.

**Options:** (a) queue the announcement and speak it with browser speech after the store assistant finishes and while no key is held; also show it on screen at once; (b) speak it at once; (c) screen only.

**Recommendation:** (a). Same rule as Q12: nothing talks over the store assistant.

**Decision (user, 2026-11-05):** No spoken announcement; joins and leaves appear only in the chat log.

### Q27: Timing tolerance for caps in tests


**What it means:** timers never fire at the exact millisecond, so tests need an allowed margin.

**Example:** in spike 02b the 150-second server cap ended the call at 151.8 s. A test demanding "exactly 150 s" would fail although the cap worked.

**Options:** (a) allow up to 5 s late for every cap; never early; (b) 1 s; (c) 10 s.

**Recommendation:** (a). 5 s of extra speech-to-text costs well under a cent.

**Decision (user, 2026-11-05):** Accepted (5 s late is fine). A "cap" is a hard time limit after which we end a call or room session to stop billing.

### Q28: Retry limit for model and network calls


**What it means:** how many times we try again after a failure before giving up. D37 forbids retry loops without a limit.

**Example:** Workers AI returns an error for gemma. Today we call glm once (the fallback). If we also retried gemma 3 times, one request could make 4 slow model calls and take 15 seconds before Margaret hears anything.

**Options:** (a) no retry of gemma; the single glm fallback call is the only retry; if glm also fails, apologise; (b) retry gemma once, then glm; (c) retry each up to 3 times.

**Recommendation:** (a). At most 2 model calls per request, so the wait stays short.

**Decision (user, 2026-11-05):** Option (a): the glm fallback is the only retry.

### Q29: Contrast for things that are not text


**What it means:** 12.4 sets 4.5:1 contrast for text. WCAG 2.1 rule 1.4.11 also asks 3:1 for things like the keyboard focus ring, the microphone level bar and button borders.

**Example:** a pale orange focus ring on a white page might be about 2:1. A low-vision Shopper pressing Tab cannot see which button is selected.

**Options:** (a) also require 3:1 for focus rings, meters and control borders; (b) text only.

**Recommendation:** (a). It costs nothing extra if chosen at design time, and the WCAG accessibility power in Kiro can check it.

**Decision (user, 2026-11-05):** Option (a): 3:1 for focus rings, meters and borders.

### Q30: Which screen reader is tested on Windows


**What it means:** the app now supports Chrome on Windows as well as macOS, but only VoiceOver (macOS) has been tested. Windows has different screen readers.

**Example:** NVDA, a free Windows screen reader, has a "browse mode" that can take single letters such as F and J for its own navigation (for example H jumps to headings). Spike 01 proved F and J work with VoiceOver, not with NVDA.

**Options:** (a) test with NVDA (free, most used on Windows); (b) Narrator (built into Windows); (c) no Windows screen reader testing.

**Recommendation:** (a), if you have a Windows computer. If not, record that Windows screen reader support is untested.

**Decision (user, 2026-11-05):** Chrome only, on macOS or Windows. The user tests Chrome on Windows once the code runs; no Windows screen reader testing is planned.

### Q31: Judge login method


**What it means:** how judges sign in, which also decides how each judge keeps their own cart (1.8).

**Options:** (a) 5 fixed accounts (admin01/kiro01 to admin05/kiro05). Example: we tell judges "use admin01 to admin05"; admin02 always gets admin02's cart. Risk: two judges both pick admin01 and share a cart. (b) One site password, then the visitor types any username (at most 10). Example: a judge enters the password, types "sarah", and gets Sarah's cart next time. Risk: typing "Sarah" on a second visit makes a new, empty cart. (c) Email sign-in with passwords we set (email via Resend free tier or Cloudflare email). Example: judge@example.com gets an email with a link. Risk: an email service to set up, and emails can land in spam during judging.

**Recommendation (agent):** (a). Simplest to build and test, nothing can fail outside our app, and a short note in the Devpost testing instructions avoids the shared-account risk.

**Decision (user, 2026-11-05):** Option (b): one site password, then a username of at least 7 letters or digits only. At most 10 usernames exist at a time; an 11th is refused.

### Q32: Keys used in the Guided_Tour


**What it means:** which keys move forward and which skip the tour.

**Example:** the tour says "Step 2 of 4: hold F and say 'do you have tomatoes'." Margaret wants to skip to the store. If skip were Space, she might press it by accident; F and J are taken by the steps themselves.

**Options:** (a) Enter = next step, Escape = skip the tour, and on the store page a "Replay tour" button (also reachable with Tab); (b) arrow keys for next and back; (c) mouse only.

**Recommendation:** (a). Enter and Escape are the standard keys for "continue" and "leave" that screen reader users already expect.

**Decision (user, 2026-11-05):** Accepted: Enter next, Escape skip, Replay tour button.

### Q33: Live or simulated calls in the Guided_Tour


**What it means:** whether tour steps talk to the real store assistant and chat room, or play a scripted version.

**Example:** step 2 asks Margaret to hold F and say "do you have tomatoes". Live: the real store assistant answers (about $0.004, and it may mishear). Simulated: a recorded answer plays every time, but she does not learn whether her own microphone and wording work. For J there may be nobody else in a chat room, so a live step would be silence.

**Options:** (a) live for the F step, with cart changes blocked (7. in Requirement 16); simulated for the J step (a scripted "friend" voice); (b) everything simulated; (c) everything live.

**Recommendation:** (a).

**Decision (user, 2026-11-05):** Everything live.

### Q34: Build the Guided_Tour ourselves or use Storylane or Supademo


**What it means:** Storylane and Supademo build click-through demos from screenshots, mostly for websites and marketing pages.

**Example:** a Supademo tour shows a screenshot with a highlighted button and the text "Click here". It does not speak each step, cannot listen to F being held, and may not work with VoiceOver, which our users need. It is also a third-party service with its own terms and plans to check.

**Options:** (a) build the tour in our own React code, reusing the store's real F and J handling; (b) use Storylane or Supademo for a separate marketing demo only, outside the app; (c) both.

**Recommendation:** (a) for the in-app tour. (b) is optional later for the Devpost page.

**Decision (user, 2026-11-05):** Build it ourselves, very simple, two parts: (a) store assistant: ask for tomatoes and change cart items; (b) chat room: talk to other users and invite them to join the default room.

