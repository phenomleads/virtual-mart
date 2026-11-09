# Phase 2 end-to-end checklist (user tests, task 8.3)

Live site: https://virtual-mart.phenomleads.workers.dev. Desktop Chrome. Reload any tab opened before today. Note the Toronto time of each block so costs can be read afterwards. Mark each line PASS or FAIL with a note.

Before a VoiceOver test on the Mac: the Chrome DevTools MCP server must be off in Kiro, and Chrome quit (Cmd+Q) and reopened (PRD01 D68).

## Results, run 1 (user, 2026-11-08, 8:45 to 9:10 pm Toronto, username test6nov2310)

| Item | Result | Note |
|------|--------|------|
| A1 resize | PASS | |
| A2 search box | PASS | |
| A3 F and J in the search box | PASS | |
| A4 coupons | PASS | |
| A5 allergy card | PASS | |
| A6 add to cart | FIXED, RETEST | Status line moved outside the scaled stage (deploy 2939fd5f). Was: FAIL | Cart works, but the screen reader says nothing after a cart change (the status line is in the page; VoiceOver did not speak it) |
| A7 cart buttons and totals | PASS | Ontario HST 13% line added (retest) |
| A8 read cart aloud | PASS | |
| B talking | PASS | Added (retest): on/off announced. Wish was: announce "store assistant on / off" and "block party on / off" to the screen reader too |
| (found) asking for cheese | FIXED, RETEST | "Do you have cheese?" was ignored twice and worked the third time. Cause: an earlier question was still waiting, so new requests were read as answers to it (see evidence) |
| (found) "still connecting" message | FIXED, RETEST | "Problem: The store is still connecting" stays on screen after the store connects again |
| C checkout and orders | PASS (group fee split PENDING) | Added (retest): end-of-day delivery, "on its way" notice. Asked: delivery happens at the end of the day; on the next visit the store assistant should say an order is on its way |
| D group delivery | PENDING | User note: the 30-minute limits belong to talking and the block party; someone who does not talk must still be able to join a group delivery |
| E screen readers | PENDING | |

## A. Store screen
1. Resize the window (small, wide, tall): the store keeps its shape with dark bars; nothing is stretched.
2. Search box: type "tomatoes", press Enter: 2 cards. Empty box and Search: all 10 products, 6 per page, "Show the next 4".
3. Typing F or J in the search box types letters; it does not start talking.
4. Coupons button: 6 products, each with "save $..." and an end date in 2027.
5. A card for something you are allergic to has an orange border and "Warning: contains ..., your allergy" first.
6. "Add to cart": the cart updates at once, the button says "Add 1 more (1 in cart)", one short status line is spoken by the screen reader.
7. Cart: minus, plus, Remove; coupon savings per line; subtotal, savings, total add up.
8. "Read my cart aloud" speaks every line and the total.

## B. Talking (gold and blue microphones, F and J)
1. Gold microphone: press, ask "do you have milk?", press again: the reply comes, the cards change.
2. Hold F: the Store assistant tab is selected by itself.
3. Blue microphone: press, talk, press again. Hold J: the Block party tab is selected by itself.
4. While the gold microphone is on, press the blue one (or switch tabs): the store assistant gets what you said so far, then the block party starts.
5. Leave the gold microphone on for 30 seconds: it turns off and sends by itself.
6. You hear the block party only while J is held or the blue microphone is on.

## C. Checkout and orders
1. "Go to checkout": a new screen with the heading Checkout; focus is on it; the Talk panel stays on the left.
2. Change quantities on the Checkout screen; Remove an item.
3. Deliver alone, pay on delivery, Place my order: confirmation shown and spoken, cart empty.
4. Your orders: the order is there with date, items, delivery and total.
5. Voice: add something, then say "I'd like to check out", then "yes": the order is placed and appears in Your orders.
6. Voice: say "check out", then "no": nothing changes.

## D. Group delivery (two laptops, two names)
1. Laptop 1: both at the block party (hold J once). Laptop 1 checks out with "Start a group delivery". Laptop 2's block party log shows "... started a group delivery".
2. Laptop 2: Checkout lists "Join ...'s group: 1 of 10 neighbors, ..., your share $5.00". Join it and place the order.
3. Laptop 1: Your orders shows "2 of 10 neighbors" and a $5.00 share.
4. Laptop 2: Your orders, "Leave the group delivery": its order becomes $10.00 alone; laptop 1 is back to $10.00 after reopening Your orders.
5. After 30 minutes the group no longer appears on Checkout.

## E. Screen readers
VoiceOver on macOS, then NVDA on Windows:
1. Headings: Talk, the search results, Your cart; on Checkout: Checkout, Your items, Delivery and Payment groups.
2. Tabs: VoiceOver says "Store assistant, selected, tab 1 of 2"; arrow keys switch tabs.
3. Microphone buttons are read as toggle buttons ("Talk to the store assistant, toggle button, not pressed").
4. Add to cart buttons say which product ("Add to cart: Roma Tomatoes").
5. Nothing is read out while F or J is held or the store assistant is speaking; one line after each reply or cart change.
6. The radio buttons on Checkout are read with their prices.

## F. After testing
Send the Toronto times of blocks B and D. The agent reads server-object time and block party minutes for those windows and records them.
