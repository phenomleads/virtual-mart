# Phase 1 end-to-end checklist (user tests, task 11.3 and 9.5)

Live site: https://virtual-mart.phenomleads.com (was virtual-mart.phenomleads.workers.dev until 2026-11-23). Desktop Chrome. Write down the Toronto time of each block so the cost analytics can be read afterwards. Mark each line PASS or FAIL with a note.

Usernames: use 2 new names for the two laptops (for example `laptopone1`, `laptoptwo2`). The store allows 10 names in total and several are already used by tests, so do the "store full" test last (D).

## A. Sign in
1. Wrong site password: plain message, no sign-in.
2. Name with fewer than 7 characters, or with a space, dash (-), underscore (_) or other symbol: plain message saying English letters and numbers only.
3. Right password and name: goes to setup.
4. (Optional, locks this computer for 15 minutes) 10 wrong passwords in a row: "Too many wrong passwords... wait 15 minutes".

## B. Setup (2 steps)
1. Every step is read out loud; focus lands on the next button each time (Tab and Enter only).
2. Choose Block when Chrome asks for the microphone: fix steps for your system are shown and read.
3. Allow the microphone: step 1 passes.
4. Start recording, stay silent, Stop recording: "We can't hear you yet" with fix steps.
5. Start recording, say "Hello Virtual Mart", Stop recording: "I heard my voice" stays disabled until "Play my recording" has played to the end.
6. Play it, then "I heard my voice: enter the store": the store opens and says the opening message (hold F, release F, hold J).
7. Reload the store page: note whether it asks for setup again or shows Start shopping; the first key or click plays the opening message.

## C. Store assistant (hold F)
1. Tap F quickly (under a quarter second): nothing happens.
2. First visit: the assistant asks about food allergies. Say "milk". It confirms with a yes/no question.
3. "Do you have tomatoes?": at most 3 products spoken, with prices said as "3 dollars and 49 cents".
4. "Add two Roma tomatoes": it asks yes or no. Say "no": the cart is unchanged.
5. Same again, say "yes": the cart shows 2, then one short status line ("Cart: ...").
6. Ask for a milk product: an allergy warning comes before anything else.
7. "What's in my cart?": a correct read-out.
8. "Remove the tomatoes": yes/no question, then removed after yes.
9. "How much protein is in ...": nutrition from the Canadian Nutrient File.
10. "Do you have caviar?": says it does not have it; nothing invented.
11. Hold F, say "I'd like...", pause 5 seconds, "two tomatoes", pause, "please", release: one request, not three.
12. Hold F while the assistant is speaking: it stops and listens.
13. Hold F for more than 30 seconds: "That's the limit for one request."
14. Shift+F and Cmd+F (Ctrl+F on Windows) do not start the assistant; typing F in a text box does not either.
15. Sign out, sign in again with the same name: the cart and allergies are still there.

## D. Block party (hold J, two laptops, two names)
1. Laptop 1 holds J: "block party enabled", then talks. Laptop 2 hears it only while laptop 2 holds J too.
2. Release J: your microphone is off and you hear nothing.
2b. Talk while holding J for more than a minute: it keeps going. At 10 minutes: "That's 10 minutes of talking. Hold J again to keep talking."
3. Holding F and J: whichever key went down first wins; the other does nothing.
4. Hold J while the store assistant is speaking: the assistant stops.
5. The block party log shows transcript lines and "joined" / "left" as text; the screen reader does not read them out while you hold a key.
6. Close the tab on laptop 1: laptop 2's block party log shows that laptop 1 left.
7. Write down the start and end times: the transcription cost with microphones off is read from them (task 9.5).
8. (Last) Sign in with an 11th new name: "The store is full: it already has 10 shoppers."

## E. Tabs, hidden tabs and idle
1. Open the store in a third tab with the same name: "already open in two tabs" message, no endless reconnecting.
2. Switch to another tab for a minute and back: "Not connected", then it reconnects by itself.
3. Leave the store tab visible and untouched for 30 minutes: "You were away for 30 minutes, so Virtual Mart paused. Press any key to come back." Press a key: it reconnects.
4. While paused, F and J do nothing until that first key press.

## F. Screen readers
VoiceOver on macOS (Chrome):
1. Nothing is announced while F or J is held, or while the assistant speaks.
2. Exactly one status line after each reply.
3. Headings (VO+Cmd+H) reach: Virtual Mart, What is happening now, Conversation, Your cart, Block party.
4. The cart list moves with the arrow keys.
5. F and J still work with Quick Nav on and off.

Windows (Chrome; NVDA if installed):
6. Sign-in, setup and a full F request work; the microphone fix steps name Windows settings.
7. Same checks as 1 to 3 with NVDA, if installed (spec open question Q30).

## G. After testing
Send the Toronto times of blocks C, D and E. The agent reads server-object time and transcription cost for those windows and records them (tasks 9.5, 11.3).
