# Phase 2 end-to-end checklist (user tests, task 8.3)

Live site: https://virtual-mart.phenomleads.com (was virtual-mart.phenomleads.workers.dev until 2026-11-23). Desktop Chrome. Reload any tab opened before today. Note the Toronto time of each block so costs can be read afterwards. Mark each line PASS or FAIL with a note.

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

## C. Checkout and orders (not in a room)
1. Sign in: the dashboard opens (rooms, Your orders, Your food allergies, New order). Change an allergy and save: the line "Allergies saved" is shown and read.
2. New order: the microphone check, then the store. "Go to checkout": a new screen with the heading Checkout; focus is on it; the Talk panel stays on the left.
3. Change quantities on the Checkout screen; Remove an item.
4. Only "Deliver to me alone: $10.00" is offered, with a note to enter a room on the dashboard. Place my order: confirmation shown and spoken, cart empty.
5. Dashboard (link at the bottom of the store): the order is there with date, items, delivery, "On its way" and total.
6. Voice: add something, then say "I'd like to check out", then "yes": the order is placed and appears on the dashboard.
7. Voice: say "check out", then "no": nothing changes.
8. Hold J: "Choose a room first to talk with your neighbors."

## C2. Allergies always current
1. Store open in one tab, dashboard in another. On the dashboard check milk and save. Back in the store: the screen reader says "Allergies updated", milk products show the warning, and "do you have milk?" warns about milk first.
2. Say "what are my allergies?": the list is read back.
3. Say "I'm also allergic to sesame": the assistant reads the new list and asks; say yes. The dashboard shows sesame checked after a reload.
4. Say "I'm not allergic to sesame anymore", then yes: sesame is gone.
5. Ask for a product, and while the question waits, change allergies on the dashboard: the next answer asks the question again with the new warnings.
6. The store's top bar: "← Dashboard" opens the dashboard; New order comes back. In a room, the bar shows the room and minutes left.
7. Press and release F, then J (in a room): you hear "... enabled" at the press and "... disabled" at the release.
8. A card with long text (Honey Almond Granola): nothing is cut off; the card list scrolls. Pages: Previous, 1, 2, Next.

## D. Neighborhood rooms (two laptops, two names, same room)
1. Laptop 1, dashboard: the 4 Toronto rooms. Enter Toronto West: "You are in Toronto West until ..." and its clock (about 60 minutes left).
2. Laptop 2, dashboard: Toronto West shows 1 of 5 people and the same end time. Enter it.
3. Both: New order. Hold J on each: you talk with each other; your words appear in the Block party log on both laptops.
4. Laptop 1: check out with "Share the delivery with your Toronto West neighbors" ($10.00 now, 1 order). The confirmation says it waits for the room's hour.
5. Laptop 2: the Block party tab lists laptop 1's name with its items. Check out with the room share: $5.00 now (2 orders).
6. Laptop 1: dashboard, Your orders: "2 orders share", $5.00 now, final at the room's end. There is no Leave button any more (orders are final; the place is held).
7. Laptop 2: open Virtual Mart in a second tab: the first tab stops and says so; a key press there takes it back.
8. Reload a laptop's store page: the Block party log comes back from the server.
9. At the room's end: both pages say the hour has ended; the orders show "On its way"; the dashboard shows Toronto West empty again.
10. Optional: in the last 10 minutes, a third name cannot enter Toronto West; its dashboard says when it opens again, and says so (spoken) when it does.

## E. Screen readers
Before VoiceOver on the Mac: in Kiro's MCP Servers panel turn `devtools` off, then quit Chrome with Cmd+Q and reopen it (PRD01 D68).
VoiceOver on macOS, then NVDA on Windows:
1. Headings: Talk, the search results, Your cart; on Checkout: Checkout, Your items, Delivery and Payment groups.
2. Tabs: VoiceOver says "Store assistant, selected, tab 1 of 2"; arrow keys switch tabs.
3. Microphone buttons are read as toggle buttons ("Talk to the store assistant, toggle button, not pressed").
4. Add to cart buttons say which product ("Add to cart: Roma Tomatoes").
5. Nothing is read out while F or J is held or the store assistant is speaking; one line after each reply or cart change.
6. The radio buttons on Checkout are read with their prices.
7. Dashboard: the h1 gets focus; each room line is read with its state in words (Open, Full, Closed to new people, your room) and its button; allergy checkboxes are read with their names.

## F. After testing
Send the Toronto times of blocks B and D (room entered, room end). The agent reads server-object time and block party minutes for those windows and records them.
