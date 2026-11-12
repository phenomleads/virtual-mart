# Requirements Document: Phase 2, gamified 2D store

## Introduction

Phase 2 turns the plain phase 1 store page into one gamified 2D store for everyone: blind, low-vision and sighted shoppers use the same pages (PRD01 D70). The engine from phase 1 stays: hold F for the store assistant, hold J for the block party, and the cart changes only after a yes (ADR002). Phase 2 adds a three-column store screen with realistic product pictures, automatic coupons, a full cart and checkout, and a group delivery that neighbors can join to share the delivery fee. A 3D store for sighted shoppers is phase 3 and is out of scope here.

Sources: PRD01 decisions D70-D80 (user, 2026-11-07), ADR002, phase 1 spec (.kiro/specs/phase1-core-engine/). Anything not decided there is listed under Open questions, not specified.

Supported platform (unchanged): desktop Chrome on Windows or macOS; VoiceOver (macOS) and NVDA (Windows).

## Glossary

- **Store_Screen**: the main 2D screen with three columns: Talk_Panel, Product_Panel, Cart_Panel.
- **Talk_Panel**: the left column, with two tabs: Store assistant and Block party.
- **Product_Panel**: the middle column; shows Product_Cards for the current Request, or the Coupon_List.
- **Cart_Panel**: the right column; always shows the cart.
- **Product_Card**: one product in the Product_Panel: picture, name, brand, size, price, unit price, Coupon, Allergen_Labels.
- **Coupon**: a discount stored in D1 for one product, with an amount and an Expiry_Date; applied automatically (D73).
- **Expiry_Date**: the last day a Coupon applies; fixed dates past the end of judging (after December 2026).
- **Coupon_List**: every product with a current Coupon, with amount and Expiry_Date.
- **Allergen_Label**: a "Contains ..." text taken only from a standard list (D77).
- **Standard_Allergen_List**: Health Canada's priority food allergens (P2-Q3, user 2026-11-07).
- **Checkout_Screen**: a separate screen to review every item, choose payment and delivery, and place the order (D79).
- **Fictional_Card**: a demo credit card option; no real card data is taken or stored.
- **Group_Delivery**: one delivery that several shoppers join; the delivery fee is shared among them (D79).
- **Stage**: the fixed-shape area that holds the Store_Screen and scales to fit the window (D74).
- **Product_Picture**: an image made with FLUX.1 schnell on Workers AI (Apache-2.0 model) with no text in it (D71).

## Requirements

### Requirement 1: One store for everyone (D70)

**User Story:** As a blind or sighted shopper, I want the same store, so that nobody gets a lesser version.

#### Acceptance Criteria

1. THE Store_Screen SHALL be the only store screen; THE Virtual_Mart SHALL have no separate blind-mode screen.
2. THE Store_Screen SHALL hold every piece of information as text in the page (headings, lists, buttons); pictures and decoration SHALL add nothing that the text lacks.
3. THE Store_Screen SHALL keep every phase 1 rule: hold F and J (phase 1 Requirement 5), one status line after each reply (12.6), nothing announced while F or J is held or the store assistant speaks (12.5), colors from tokens with checked contrast.
4. THE Store_Screen SHALL call the voice agent "store assistant" everywhere, with no personal name (D76).

### Requirement 2: Screen shape and scaling (D74)

**User Story:** As a shopper on any screen, I want the store to keep its shape, so that it never looks stretched or squashed.

#### Acceptance Criteria

1. THE Stage SHALL be 16:9, designed at 1920x1080 (P2-Q1).
2. WHEN the window size changes, THE Stage SHALL scale to the largest size that fits the window and keep its aspect ratio; the leftover space SHALL show as empty bars.
3. THE Stage SHALL never block a screen size.
4. THE Stage SHALL keep text selectable and readable by screen readers after scaling (scaling SHALL NOT turn the page into an image).

### Requirement 3: Talk_Panel (D72)

**User Story:** As a shopper, I want my conversation with the store assistant and the block party in one place, so that I know who I am talking to.

#### Acceptance Criteria

1. THE Talk_Panel SHALL have two tabs, "Store assistant" and "Block party", operable with Tab and arrow keys (ARIA tabs pattern).
2. WHEN a Hold on F starts, THE Talk_Panel SHALL show the Store assistant tab; WHEN a Hold on J starts, it SHALL show the Block party tab.
3. THE Store assistant tab SHALL show the conversation, what is heard right now, and the request stage (phase 1 Pipeline_Display).
4. THE Block party tab SHALL show the people in the room by name only, with no faces or photos (D78), and the chat log (phase 1 Requirement 10).
5. THE Talk_Panel SHALL show "Hold F to talk to the store assistant" and "Hold J to talk in the block party" at all times.
6. THE Talk_Panel SHALL have two press-to-talk buttons, "Talk to the store assistant" (gold microphone) and "Talk at the block party" (blue microphone), for shoppers who click or tap instead of holding a key (user, 2026-11-07). The first press starts talking exactly like holding the key; the second press stops and sends, exactly like releasing it. Each is a toggle button (`aria-pressed`) and works with the mouse, Enter and Space.
7. WHILE a press-to-talk button is on, THE button SHALL show "Listening. Press again to send." in text and the same limits SHALL apply as for a key hold (store assistant 30 seconds, block party 10 minutes); at the limit it turns off and sends.
8. WHEN the shopper switches tabs (or presses the other channel's button) while a channel is on, THE Talk_Panel SHALL turn the first channel off as if its key were released (what was said so far is sent), then show the other tab; a button press then starts the other channel (user, 2026-11-07).
9. WHILE F is held, J SHALL do nothing, and the other way round (phase 1 rule: the key held first wins); holding F or J SHALL switch to its tab automatically (3.2).

### Requirement 4: Product_Panel and Product_Cards (D72, D80)

**User Story:** As a shopper, I want to see every kind of product I asked for with its facts, so that I can choose.

#### Acceptance Criteria

1. WHEN the store assistant answers a Request that names products, THE Product_Panel SHALL show a heading with the Request (for example "Your search: tomatoes") and a Product_Card for every matching product.
2. EACH Product_Card SHALL show, as text: name, brand, size (grams, millilitres or count), price, unit price, Coupon amount and Expiry_Date if any, the price after the Coupon, and every Allergen_Label.
3. EACH Product_Card SHALL show a Product_Picture with empty alt text (the text already describes the product).
4. EACH Product_Card SHALL have an "Add to cart" button that works with Tab and Enter.
5. WHEN a product contains an allergen the shopper told the store assistant about, THE Product_Card SHALL say so first, in words ("Warning: contains milk, which you are allergic to").
6. THE Product_Panel SHALL show at most 6 Product_Cards at once (the first catalog has 10 products; about 50 later, P2-Q11), say how many exist ("6 of 9 shown") and offer a way to see the rest (P2-Q4).
7. THE store assistant SHALL still speak at most 3 products per reply (phase 1 Q24); the Product_Panel MAY show more.
8. THE Product_Panel SHALL have a search box labeled "Search products" with a Search button, so a shopper can search without talking (user, 2026-11-07). Typed searches use the same catalog search in code (no model call) and fill the same Product_Cards; F and J typed in the box are letters, not holds (phase 1 Requirement 5.4).

### Requirement 5: Allergen labels from standard lists only (D77)

**User Story:** As a shopper with a food allergy, I want allergen labels I can trust, so that I do not buy something unsafe.

#### Acceptance Criteria

1. THE Virtual_Mart SHALL label allergens only with names from the Standard_Allergen_List.
2. EACH product's allergen list in D1 SHALL record its source (the product recipe and the list it follows).
3. THE Virtual_Mart SHALL never invent allergen categories (for example "nightshade").
4. THE Virtual_Mart SHALL show on every Product_Card and the Checkout_Screen that brands, recipes and allergens are fictional demo data.

### Requirement 6: Coupons (D73)

**User Story:** As a shopper who shops by coupons, I want to see what is on sale and get the discount without effort.

#### Acceptance Criteria

1. THE Virtual_Mart SHALL store each Coupon in D1 with its product, amount, and Expiry_Date.
2. WHILE a Coupon's Expiry_Date has not passed, THE Virtual_Mart SHALL apply it automatically to every unit of that product in the cart; the shopper SHALL do nothing to get it.
3. THE Product_Card, Cart_Panel and Checkout_Screen SHALL show each applied Coupon as text: amount saved and Expiry_Date.
4. WHEN the shopper asks for coupons or deals, THE store assistant SHALL list them (at most 3 spoken) and THE Product_Panel SHALL show the Coupon_List.
5. THE Product_Panel SHALL offer a "Coupons" button that shows the Coupon_List.
6. THE prices and Coupon amounts SHALL be computed in code from D1 data, never by the model (ADR002).

### Requirement 7: Cart_Panel (D72, D79)

**User Story:** As a shopper, I want to see and change my cart at any time.

#### Acceptance Criteria

1. THE Cart_Panel SHALL always show each line (name, quantity, line price, Coupon saved), the subtotal, total savings and the total.
2. THE Cart_Panel SHALL offer, per line, buttons to add one, remove one and remove the line, each with a full accessible name ("Remove one Roma Tomatoes").
3. WHEN a cart button changes the cart, THE Virtual_Mart SHALL change it through the phase 1 Cart_Reducer and announce one status line ("Roma Tomatoes: 2. Cart: 3 items, $11.20").
4. THE Cart_Panel SHALL offer "Read my cart aloud" and "Go to checkout" buttons.
5. A cart button SHALL change the cart at once; the click is the shopper's keyed confirmation (P2-Q2). Changes asked for by voice keep the yes/no rule (ADR002).

### Requirement 8: Checkout_Screen (D79)

**User Story:** As a shopper, I want to check my order one last time and choose payment and delivery.

#### Acceptance Criteria

1. WHEN the shopper chooses "Go to checkout", THE Virtual_Mart SHALL open the Checkout_Screen with its own heading and move focus to it.
2. THE Checkout_Screen SHALL list every item with quantity, price, Coupon saved and Allergen_Labels, then subtotal, savings, delivery fee and total.
3. THE Checkout_Screen SHALL let the shopper change quantities and remove items, with the same rules as the Cart_Panel.
4. THE Checkout_Screen SHALL offer two payment options: "Pay on delivery" and "Fictional_Card"; it SHALL take no real card data.
5. THE Checkout_Screen SHALL offer delivery alone or joining a Group_Delivery, with the delivery fee for each choice.
6. WHEN the shopper places the order, THE Virtual_Mart SHALL confirm it by text and speech (order number, total, delivery choice), empty the cart, and add the order to "Your orders", kept 30 days (P2-Q6).
7. THE store assistant SHALL be able to read the order summary and place the order after a spoken yes.

### Requirement 8b: Tax and delivery time (user, 2026-11-08, PRD01 D89)

1. THE Cart_Panel and Checkout_Screen SHALL show Ontario HST at 13% on items (and on delivery at checkout) as its own line; this is a demo rate.
2. THE order confirmation SHALL say the order is delivered by the end of the day; on the next visit that day, THE store assistant's first reply SHALL say the order is on its way, and "Your orders" SHALL show "On its way".

### Requirement 9: Group_Delivery (D79)

**User Story:** As a shopper, I want to invite my neighbors to share one delivery, so that we each pay a smaller fee. This is the reason the block party exists (user, 2026-11-07).

#### Acceptance Criteria

1. THE Virtual_Mart SHALL let a shopper start a Group_Delivery or join an open one.
2. THE Virtual_Mart SHALL split a $10.00 delivery fee equally among the shoppers in a Group_Delivery (at most 10) and show each shopper's share ("$2.50 each with 4 neighbors").
3. THE Virtual_Mart SHALL tell shoppers in the block party when a Group_Delivery opens, gains a member, or closes.
4. A Group_Delivery SHALL take new members for 30 minutes after it starts, and for 30 more minutes after each new member joins (user, 2026-11-08); membership never depends on talking or the block party; it takes at most 10 members; IF a member leaves before it closes, THEN THE Virtual_Mart SHALL share the fee again among the rest (P2-Q5).

### Requirement 10: Product pictures and catalog (D71, D80)

**User Story:** As a shopper, I want realistic pictures and enough products to choose from.

#### Acceptance Criteria

1. THE Product_Pictures SHALL be made with FLUX.1 schnell on Workers AI, with no text, logos or real brands in them; package text SHALL be added in code.
2. THE Virtual_Mart SHALL record, for every Product_Picture, the model, prompt, date and licence in .kiro/evidence.
3. THE catalog in D1 SHALL hold enough products that common requests show several kinds (size: Open question P2-Q4), each with Canadian Nutrient File nutrition, Allergen_Labels and a fictional brand.
4. THE Product_Pictures SHALL be served as static assets; no picture SHALL be generated while a shopper waits.

### Requirement 11: Accessibility checks

**User Story:** As the operator, I want proof that the new screens work without sight.

#### Acceptance Criteria

1. THE vm-voice-a11y and oxlint jsx-a11y checks SHALL pass (pnpm run verify).
2. THE Store_Screen and Checkout_Screen SHALL score 100 for accessibility in Lighthouse.
3. THE user SHALL complete the phase 2 checklist with VoiceOver on macOS and NVDA on Windows.
4. EVERY state (selected tab, coupon applied, allergen warning, order placed) SHALL be shown by text or shape as well as color.

### Requirement 12: Cost safety (unchanged from phase 1, D37)

1. THE new screens and features SHALL add no timers, alarms or sockets without a cap (cost rules COST-1 to COST-6).
2. Group_Delivery SHALL NOT keep a Durable Object awake while it waits for members (Open question P2-Q5 covers the design).

## Decisions on the open questions (user, 2026-11-07)

| Id | Decision |
|----|----------|
| P2-Q1 | 16:9, designed at 1920x1080 |
| P2-Q2 | Cart buttons change the cart at once, then one status line; the click is the keyed confirmation (PRD01). Voice keeps the yes/no rule (ADR002) |
| P2-Q3 | Health Canada priority food allergens only |
| P2-Q4 | About 50 products; 6 Product_Cards at a time with "6 of N shown" and a way to see the rest |
| P2-Q5 | $10.00 delivery fee split equally; at most 10 members; open 30 minutes after it starts; if a member leaves before it closes, the fee is shared again among the rest; any shopper may join (agent's proposal, not objected to) |
| P2-Q6 | Confirmation plus a "Your orders" list kept 30 days |
| P2-Q8 | UI mock review: keep 6 cards; dark slate and gold theme because of its contrast; add a search box in the middle pane |
| P2-Q9 | Press-to-talk buttons for both channels, next to the F and J keys (user) |
| P2-Q10 | Switching tabs turns off the channel that was on (sent as if released); holding F or J switches tabs automatically; the block party is heard only while J is held or its button is on (user) |
| P2-Q11 | Catalog: start with 10 products, add more later (user); review list in catalog-v1.md |
| P2-Q7 | The chat room is now the Block party (user: "Block party for now"); American English everywhere (D83) |

Motivation for the Block party (user, 2026-11-07): it is for friends and neighbors. Shoppers invite their neighbors so they can share one delivery and split the fee. The store gains too: more deliveries go out together at the same time of day, and the store may choose to waive or reduce separate delivery fees for each person. Later (not phase 2): check addresses to work out distance and the real cost of a shared delivery.

## Open questions (as first asked)

| Id | Question | Why it matters now |
|----|----------|--------------------|
| P2-Q1 | Stage design size: 16:9 at 1920x1080 (fits most laptops), or 16:10 (MacBooks)? | Every layout measurement depends on it |
| P2-Q2 | Cart buttons (+, -, remove, Add to cart): change the cart at once with a status line, or ask "Add 1 Roma Tomatoes, $1.99? Yes or no" first? ADR002 says changes need a yes; PRD01 allows a keyed confirmation | Decides whether ADR002 needs an update |
| P2-Q3 | Allergen list: Health Canada only (11 priority allergens plus gluten sources and sulphites), or Health Canada plus the US FDA 9 (they differ: mustard, sulphites)? | The D1 data and labels |
| P2-Q4 | Catalog size (about 40-60 products?) and how many Product_Cards show at once (6?) | Picture count, layout |
| P2-Q5 | Group_Delivery rules: fee amount, how long a group stays open, maximum members, what happens when someone leaves; does it have to be people in the block party? | Requirement 9 cannot be designed without it |
| P2-Q6 | Does the order need to exist after checkout (an order history), or only the confirmation? | Storage design |

## Addendum A (2026-11-08, approved; built and live 2026-11-09): neighborhood rooms replace open group deliveries (PRD01 D90, D92)

Replaces Requirement 9. The user approved the plan ("just implement code now"); design and tasks: Addendum A in design.md and tasks.md.

Decided by the user:
1. Four fixed rooms, each with its own Block party voice chat: Toronto Downtown, Toronto North, Toronto West, Toronto East. Reason: a store sets its own delivery areas so one bulk delivery per area is cost-efficient for owner and customers.
2. A room's 1-hour clock starts when the first person enters; everyone in and outside the room sees the time left.
3. At most 5 people per room (user, 2026-11-08; was 10). Entering holds a place for that room's hour.
4. A room takes no new people when less than 10 minutes are left; the shopper is told when it reopens.
5. At the end of the hour, the orders placed in the room in that hour go to the store together; the $10.00 delivery fee is split equally among them. Until then each checked-out shopper sees "your share now" and the time it becomes final.
6. A shopper who has not checked out when the hour ends is removed from the room; their cart is kept; they must enter a room again (a new hour) to share a delivery.
7. Orders are final once placed (no changes, no cancel).
8. Everyone in the room sees a list of the room's members and, for those who checked out, their order.
9. A shopper may deliver alone instead ($10.00).
10. One store tab per username.

Answers (user, 2026-11-08):
11. Every room delivery starts only when the room's hour ends, also for a shopper who is alone in the room (they pay $10.00 unless someone joins in time). Reason: a late neighbor can still join and lower everyone's fee.
12. A place stays held until the hour ends, also after checkout.
13. A shopper may leave a room before checking out; the place frees up for someone else.
14. Outside a room, J and the blue microphone say "Choose a room first to talk with your neighbors."
15. The room's order list shows items (demo for judges; real customers would see names only).
16. One store tab per username, in any browser: opening a second tab closes the first one with a message.
17. When a room reopens, the page tells waiting shoppers (on screen and spoken). The browser does this from the known reopen time; no server timer.
18. The room picker is on the dashboard (D92, built in the same round). Later: also in the Block party tab.
19. Limits are tested against one room; all rooms full is not tested.
20. Voice limit in a room (user, 2026-11-08): until the room's hour ends instead of 20 minutes; the 10-minute "no J" leave stays (they stay in the room; J brings them back).
21. Live transcription cost (measured 2026-11-08): billed for every connected minute even with the microphone muted, $0.0184 per participant-minute. Decided by the user: keep live transcription (PRD01 D93).

Added while building (2026-11-08 and 11-09):
22. Shared room log (user: keep it on the server and reconcile): each page sends only the lines its own shopper said; the server tags each line with the session's username and keeps it for the room's hour (at most 500 lines, deleted 1 day after the hour). A page loads the log when it opens, reconnects or shows the Block party tab, and merges it with what it heard.
23. Dashboard (D92): the page after sign-in, with the rooms (clock, head count, Enter, Move, Leave), past orders with the room share, allergy checkboxes and New order. The store's own orders screen is removed; the store links to the dashboard.
24. A room's hour ends on the whole minute (59 to 60 minutes after the first person entered), so every time shown or spoken is exact.
25. Voice checkout: in a room and not checked out yet, "check out" asks to place the order shared with that room's neighbors; otherwise delivered alone. Deliver alone is also on the Checkout screen.
26. A shopper who checked out in a room cannot enter another room until that hour ends (the place is held).
27. The browser leaves the voice chat when the room's hour ends and after 10 minutes without J; the server removes the shopper from the voice chat at the room's end, and at once when the shopper leaves or changes rooms.
28. Allergies are always current (user, 2026-11-09, PRD01 D94): every answer is checked against the saved list as it is at that moment, whether it was changed on the dashboard or by voice. By voice the shopper can ask for the list and change it; code works out the new list and saves it only after a yes.
29. The store's Dashboard button is a large back button at the top left; the dashboard uses the store's look (same Stage and dark theme).
