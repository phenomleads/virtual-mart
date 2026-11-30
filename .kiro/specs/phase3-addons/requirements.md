# Requirements Document

## Introduction

Phase 3 add-ons are eleven changes to the 2D Virtual Mart that is live today (phase 1 core engine, phase 2 gamified 2D store, phase 2 Addendum A neighborhood rooms). There is no 3D in this work. The store stays one store for everyone (PRD01 D70) on desktop Chrome for Windows and macOS, with VoiceOver and NVDA.

The features are:

- F1 Private rooms: a shopper creates an invite-only room next to the 4 fixed Toronto rooms, with a name, a postal code or ZIP code and a self-drawn 10 km map.
- Geocoding for F1: a postal code or ZIP code lookup built into the code, for Ontario and California only.
- F2 Light and dark mode for seniors and low-vision shoppers on every page (login, setup, dashboard and store), with dark as the default.
- F3 Catalog growth: 20 new products (30 in total) and 6 new coupons.
- F4 A "Go to dashboard" link in the Block party tab when the shopper is in no room.
- F5 A microphone selector.
- F6 A microphone permission change listener.
- F8 A spoken "One moment." when classifying an answer takes more than 3 seconds.
- F9 A code-written follow-up for a bare "yes" right after products were shown.
- F10 A live microphone level meter on the store page.
- F11 Six setup failure drawings of our own and a "Technical details" area.
- F12 Focus rules on the setup page and a login page with no console errors.

Feature 7 (AI Search) was dropped by the user and is out of scope.

Sources: the user's feature list and clarify answers for this spec; phase 1 spec (.kiro/specs/phase1-core-engine/requirements.md, Requirements 2, 4, 7, 8, 11); phase 2 spec and its Addendum A (.kiro/specs/phase2-gamified-2d-store/requirements.md); PRD01 decisions D37, D73, D77, D81, D83, D90, D92-D96; ADR001 (platform, Durable Object cost rules); ADR002 (the store assistant only proposes); scratchpad/hard-rules.md (see "Rules check").

## Glossary

- **Virtual_Mart**: the whole web app (Worker, Durable Objects, D1 and the React pages).
- **Login_Page**: the sign-in page (site password and username).
- **Dashboard**: the page after sign-in with rooms, past orders, allergies and New order (PRD01 D92).
- **Setup_Page**: the microphone check page shown before the store (phase 1 Requirement 2).
- **Store_Page**: the three-column store screen, including the Checkout_Screen (phase 2).
- **Checkout_Screen**: the order review and payment screen inside the Store_Page (phase 2 Requirement 8).
- **Talk_Panel**: the left column of the Store_Page with the Store assistant and Block party tabs.
- **Block_Party_Tab**: the Talk_Panel tab for the room voice chat (hold J).
- **Registry**: the server object that holds every room, its members, places and clock (phase 2 Addendum A).
- **Fixed_Room**: one of the 4 rooms Toronto Downtown, Toronto North, Toronto West and Toronto East (PRD01 D90).
- **Private_Room**: a room created by a shopper, entered only by usernames on its Allowlist.
- **Creator**: the shopper who created a Private_Room.
- **Allowlist**: the usernames allowed to enter one Private_Room; the Creator is always on it.
- **Invitee**: a username on a Private_Room's Allowlist other than the Creator.
- **Non_Invitee**: a signed-in username that is not on a Private_Room's Allowlist.
- **Room_Hour**: a room's open period. It starts when the first person enters and ends on the whole minute 59 to 60 minutes later (phase 2 Addendum A item 24).
- **Last_Call**: the final 10 minutes of a Room_Hour, when the room takes no new people.
- **Room_Place**: a held spot in a room for the rest of the Room_Hour; at most 5 per room.
- **Checked_Out_Place**: a Room_Place whose shopper placed an order in that room during the current Room_Hour.
- **Room_Meeting**: the RealtimeKit meeting that carries a room's Block party voice chat.
- **Postal_Code**: a Canadian postal code typed by a shopper, in the form A1A 1A1, a1a1a1 or A1A-1A1.
- **FSA**: forward sortation area, the first 3 characters of a Postal_Code (for example M5V).
- **ZIP_Code**: a US ZIP code typed by a shopper, in the form 12345 or 12345-6789.
- **ZCTA**: a US Census ZIP Code Tabulation Area, identified by 5 digits.
- **Area_Code**: a Postal_Code or ZIP_Code.
- **Code_Normalizer**: pure code that turns a typed Area_Code into its standard form ("A1A 1A1" or "12345") or reports it as not well formed.
- **Code_Lookup**: pure code that returns the center point (latitude and longitude) for an FSA or ZCTA from the Area_Table.
- **Area_Table**: the table of Ontario FSA centers and California ZCTA centers kept in the source code, produced once by the Area_Script.
- **Area_Script**: a script in scripts/ that computes the Area_Table from the Statistics Canada FSA boundary file and the US Census ZCTA Gazetteer file.
- **Distance_Calculator**: pure code that computes the great-circle distance in kilometers between two points and the point at a given distance and compass direction from a center.
- **Room_Map**: an SVG map drawn by Virtual_Mart code for a Private_Room: center pin, 10 km circle, N, S, E and W markers, a 0-5-10 km scale bar, a title and a description.
- **Theme**: the color scheme of every page (Login_Page, Setup_Page, Dashboard and Store_Page): Dark_Theme (the default) or Light_Theme.
- **Dark_Theme**: the dark color scheme, the default on every page.
- **Light_Theme**: the light color scheme for seniors and low-vision shoppers.
- **Theme_Toggle**: the button that switches between Dark_Theme and Light_Theme. Its text names the Theme it switches to ("Light mode" while Dark_Theme is on, "Dark mode" while Light_Theme is on).
- **Color_Pair**: a foreground and background color used together, declared in src/client/styles/tokens.css with a `contrast:` comment.
- **A11y_Script**: the vm-voice-a11y power script run by `pnpm run verify`.
- **StatusAnnouncer**: the only owner of screen reader live regions (src/client/status/StatusAnnouncer.tsx).
- **Speech_Module**: the only owner of spoken output in the browser (src/client/speech.ts).
- **Store_Assistant**: the voice agent reached by holding F; it only proposes, and code applies cart changes after a yes (ADR002).
- **Turn_Handler**: the server code that handles one Store_Assistant request.
- **Answer_Classification**: the model call that decides whether an answer is yes, no, an option or unclear, or what allergy change the shopper asked for (PRD01 D49, D94).
- **Interim_Line**: the spoken text "One moment."
- **TimerRegistry**: the only owner of timers (src/shared/timers.ts, cost rule COST-3).
- **Pending_Proposal**: a cart change the Store_Assistant asked about and that waits for yes or no (phase 1 Requirement 8).
- **Recent_Products**: the products the Product_Panel showed for the Store_Assistant's previous reply.
- **Bare_Yes**: an answer that the Turn_Handler classifies as yes and that names no product, number or amount.
- **Product_Panel**: the middle column of the Store_Page that shows Product_Cards.
- **Catalog**: the products and coupons stored in D1.
- **Catalog_Category**: one of the 9 product categories of the Catalog, listed by name in the design document.
- **Priority_Allergens**: the 12 Health Canada priority allergen names in `ALLERGENS` (src/shared/catalog.ts): peanuts, tree nuts, sesame, milk, eggs, fish, crustaceans and molluscs, soy, wheat, mustard, gluten sources, sulfites.
- **CNF**: Canadian Nutrient File 2015, Health Canada, Open Government Licence - Canada.
- **CNF_FoodID**: the FoodID of one food in the CNF "FOOD NAME" table.
- **Product_Picture**: a 512 x 512 pixel JPEG image of one product.
- **Image_Script**: a script in scripts/ that draws Product_Pictures in code, with no AI image model and no 3D.
- **Mic_Selector**: a list control that chooses the microphone used by Virtual_Mart.
- **Level_Meter**: a live display of how loud the microphone input is.
- **Failure_Cause**: one of the six phase 1 microphone failure causes: Chrome site block, macOS block, prompt closed, no microphone, microphone in use, silent microphone.
- **Failure_Drawing**: an SVG drawing made for Virtual_Mart that shows how to fix one Failure_Cause.
- **Technical_Details**: a closed-by-default expandable area that shows the browser's error name and message.
- **Session_API**: the server route that tells the page whether the browser is signed in.
- **Cost_Auditor**: the read-only cost-auditor custom agent (.kiro/agents/).
- **A11y_Reviewer**: the read-only a11y-reviewer custom agent (.kiro/agents/).
- **Live_Site**: https://virtual-mart.phenomleads.com.

## Requirements

### Requirement 1: Area code format and normalization (geocoding)

**User Story:** As a Creator, I want to type my postal code or ZIP code the way I usually write it, so that I do not have to learn a format.

#### Acceptance Criteria

1. WHEN a shopper submits a Postal_Code in the form A1A 1A1, a1a1a1 or A1A-1A1, THE Code_Normalizer SHALL return the code in upper case in the form "A1A 1A1".
2. WHEN a shopper submits a ZIP_Code in the form 12345 or 12345-6789, THE Code_Normalizer SHALL return the first 5 digits ("12345").
3. THE Code_Normalizer SHALL remove spaces at the start and end of the typed text before checking the form.
4. IF the typed text matches neither the Postal_Code forms nor the ZIP_Code forms, THEN THE Virtual_Mart SHALL refuse it with "Enter a Canadian postal code like M5V 2T6 or a US ZIP code like 94103." (As built, the Dashboard offers only the curated areas of Addendum A item A1 in a select, so this refusal is a server-side guard for direct API calls.)
5. THE Code_Normalizer SHALL return the same result when given its own output as input (normalizing twice equals normalizing once).

### Requirement 2: Area lookup for Ontario and California (geocoding)

**User Story:** As a Creator in Ontario or California, I want my area found without a paid map service, so that the room map shows where the room is.

#### Acceptance Criteria

1. WHEN the Code_Normalizer returns a Postal_Code, THE Code_Lookup SHALL look up the center by the FSA (the first 3 characters).
2. WHEN the Code_Normalizer returns a ZIP_Code, THE Code_Lookup SHALL look up the center by the 5-digit ZCTA.
3. THE Area_Table SHALL hold only Ontario FSAs and California ZCTAs, each with a latitude and longitude.
4. THE Area_Table SHALL be part of the source code; THE Virtual_Mart SHALL use no D1 table and no D1 migration for locations.
5. THE Code_Lookup SHALL answer without any network call (no third-party geocoding service at run time).
6. IF a normalized Area_Code is not in the Area_Table or not one of the curated areas (Addendum A item A1), THEN THE Virtual_Mart SHALL refuse it on the server with a plain-words message.
7. THE Area_Script SHALL compute each FSA center from the Statistics Canada FSA boundary file and each ZCTA center from the US Census ZCTA Gazetteer file, and SHALL write the Area_Table once; the Area_Table SHALL be re-created only by running the Area_Script again.
8. THE Area_Script SHALL write, at the top of the Area_Table file, the source file names, download dates and licences (Statistics Canada: Open Government Licence - Canada; US Census Gazetteer: public domain).
9. THE licence of the Statistics Canada FSA boundary file SHALL be checked on its official page and recorded in PRD01 before the Area_Script uses the file.

### Requirement 3: Data credits on the Dashboard

**User Story:** As the operator, I want the data sources credited, so that Virtual Mart follows the data licences.

#### Acceptance Criteria

1. THE Dashboard footer SHALL credit, as text, Statistics Canada (FSA boundary file, Open Government Licence - Canada), the US Census Bureau (ZCTA Gazetteer) and Health Canada (Canadian Nutrient File, Open Government Licence - Canada).
2. THE Dashboard footer credits SHALL be readable in both Dark_Theme and Light_Theme with a declared Color_Pair.

### Requirement 4: Creating a Private_Room (F1)

**User Story:** As a shopper, I want to create a private room for my friends and family, so that we can talk and share one delivery without strangers.

#### Acceptance Criteria

1. THE Dashboard SHALL offer room creation in three steps (Addendum A item A1): Step 1 a Toronto / San Francisco city switcher, Step 2 a select of that city's curated areas (11 in all), Step 3 a Public / Private select. The 4 Fixed_Rooms of phase 2 are replaced by Public_Rooms created on demand (no empty preloaded rooms).
2. WHEN a shopper creates a Private_Room, THE Dashboard SHALL ask for a room name, the area from Step 2 and, optionally, at most 4 usernames to invite (the room holds 5 Room_Places, one of them the Creator's).
3. IF the room name, after removing spaces at the start and end, is shorter than 3 or longer than 40 characters, THEN THE Dashboard SHALL refuse it and say "Room names are 3 to 40 characters."
4. IF the creation is refused, THEN THE Dashboard SHALL keep the form open with the entered values and move focus to the field at fault.
5. IF a shopper who already has an active Private_Room tries to create another, THEN THE Registry SHALL refuse and THE Dashboard SHALL say "You already have a private room open. It ends at <time>."
6. WHEN the Registry creates a Private_Room, THE Registry SHALL put the Creator on the Allowlist, enter the Creator into the room and start the Room_Hour.
7. WHEN a Room_Hour of a Private_Room ends, THE Registry SHALL close that Private_Room, and THE Creator SHALL then be free to create a new Private_Room.
8. WHEN a Private_Room is created, THE Virtual_Mart SHALL announce "Private room <name> created. You are in the room." once through the StatusAnnouncer. THE Dashboard SHALL not also speak it with the Speech_Module, so browser speech never talks over VoiceOver or NVDA (Addendum A item A8).
9. IF a shopper submits more than 4 usernames to invite at creation, THEN THE Virtual_Mart SHALL refuse the creation, keep the form open with the entered values and say "You can invite up to 4 people when you create a room."

### Requirement 5: Allowlist (F1)

**User Story:** As a Creator, I want to choose who may enter by username, so that I do not need to share a password.

#### Acceptance Criteria

1. THE Registry SHALL accept a username for an Allowlist only when the username passes the existing username rule (English letters or numbers, 7 to 32 characters).
2. WHILE a Private_Room is open, THE Dashboard SHALL let the Creator add usernames to the Allowlist.
3. WHEN the Creator adds a username to the Allowlist, THE Registry SHALL leave every shopper's current room and Room_Place unchanged.
4. WHEN a username is added to the Allowlist, THE Dashboard of that Invitee SHALL show the Private_Room card with Enter (when the Invitee is in no room) or Move (when the Invitee is in another room), the next time the Dashboard loads its room list.
5. THE Registry SHALL keep the Creator on the Allowlist for the whole Room_Hour.
6. IF a Non_Invitee asks to enter a Private_Room, THEN THE Registry SHALL refuse and THE Virtual_Mart SHALL say "Invite only: ask <creator> to add your username."
7. THE Registry SHALL check the Allowlist on the server for every enter and move request, including requests that do not come from the Dashboard.
8. THE Registry SHALL send a Non_Invitee only the Creator's username and the words "Invite only" for a Private_Room; the room name, Area_Code, Room_Map, member list, orders and clock SHALL be sent only to the Creator and Invitees.

### Requirement 6: One room at a time (F1)

**User Story:** As a shopper, I want to be in only one room at a time, so that my delivery share is clear.

#### Acceptance Criteria

1. THE Registry SHALL hold at most one Room_Place per username across all Fixed_Rooms and Private_Rooms.
2. WHEN a shopper without a Checked_Out_Place enters or creates a room while in another room, THE Registry SHALL take the shopper out of the other room and free that Room_Place in the same step.
3. WHILE a shopper holds a Checked_Out_Place, THE Registry SHALL refuse to let that shopper enter, move to or create another room until that Room_Hour ends, and THE Virtual_Mart SHALL say "You checked out in <room>. You can join another room after <time>."
4. WHEN a shopper leaves a room for another room, THE Virtual_Mart SHALL remove the shopper from the old room's Room_Meeting at once (phase 2 Addendum A item 27).

### Requirement 7: Private_Room uses the Fixed_Room rules (F1)

**User Story:** As a shopper in a Private_Room, I want the same rules as the neighborhood rooms, so that nothing new needs to be learned.

#### Acceptance Criteria

1. THE Registry SHALL end a Private_Room's Room_Hour on the whole minute, 59 to 60 minutes after the room was created.
2. THE Registry SHALL hold at most 5 Room_Places in a Private_Room.
3. WHILE a Private_Room is in Last_Call, THE Registry SHALL refuse new people and THE Virtual_Mart SHALL say when the room ends.
4. WHEN a Private_Room's Room_Hour ends, THE Virtual_Mart SHALL split the $10.00 delivery fee equally among the orders placed in that room in that Room_Hour.
5. WHEN a Private_Room's Room_Hour ends, THE Registry SHALL take out every shopper who did not check out, and THE Virtual_Mart SHALL keep those shoppers' carts.
6. THE Registry SHALL decide the end of a Room_Hour from the clock when the room is read, with no repeating alarm (PRD01 D90, cost rule COST-1).

### Requirement 8: Room_Map (F1)

**User Story:** As a Creator or Invitee, I want to see the room's area on a simple map, so that I know which neighborhood the room is for.

#### Acceptance Criteria

1. THE Room_Map SHALL show a center pin at the Area_Code's center, a circle with a 10 km radius, N, S, E and W markers on the circle, and a scale bar labeled 0, 5 and 10 km.
2. THE Room_Map SHALL be drawn by Virtual_Mart code as SVG, with no map tiles, no map library and no network request.
3. THE Room_Map SHALL have an accessible title ("Map of the area around <FSA or ZIP>") and a text description that names the code, the province or state, and the 10 km circle.
4. THE Distance_Calculator SHALL place each N, S, E and W marker at 10 km (plus or minus 0.1 km) from the center.
5. THE Distance_Calculator SHALL return 0 km for the same point and the same distance in both directions between two points.
6. THE Registry SHALL decide entry to a Private_Room only from the Allowlist and the room rules; distance SHALL take no part in that decision. For Public_Rooms, THE Registry SHALL refuse to create a new Public_Room in the same area or within 10 km (Haversine, PUBLIC_ROOM_OVERLAP_KM) of an open Public_Room, and SHALL name that room so the shopper can enter it instead.
7. THE Room_Map SHALL use only declared Color_Pairs, with lines and markers at a contrast of at least 3:1 against the map background in both Themes.

### Requirement 9: Private_Room voice (F1)

**User Story:** As the operator, I want private rooms to cost no more than the fixed rooms, so that there are no bill shocks.

#### Acceptance Criteria

1. WHEN a Creator creates a first Private_Room, THE Virtual_Mart SHALL create one Room_Meeting for that Creator and save its id.
2. WHEN a Creator creates a later Private_Room, THE Virtual_Mart SHALL reuse that Creator's saved Room_Meeting.
3. THE Virtual_Mart SHALL hold at most 15 private Room_Meetings (one per username) and at most 11 public Room_Meetings (one per curated area, table area_meetings), and SHALL keep and reuse each one after its room closes.
4. IF creating a Room_Meeting fails, THEN THE Registry SHALL not create the Private_Room and THE Dashboard SHALL say "The private room could not be created. Try again in a minute."
5. THE Block party voice caps SHALL stay as in phase 2 Addendum A: a J hold ends after 10 minutes, the browser leaves the voice chat after 10 minutes without J, and the server removes the shopper from the Room_Meeting at the end of the Room_Hour with one one-shot alarm. In addition (Addendum A item A2), the browser leaves the voice chat 2 seconds after J is released (ROOM_AFTER_RELEASE_MS), and the server removes the participant (RealtimeKit kick) on POST /api/room/leave and when it closes an idle socket.

### Requirement 10: Light and dark mode (F2)

**User Story:** As a senior or low-vision shopper, I want to choose a light or a dark color scheme on every page, so that I can read Virtual Mart comfortably.

#### Acceptance Criteria

1. THE Login_Page, THE Setup_Page, THE Dashboard and THE Store_Page (including the Checkout_Screen) SHALL each show a Theme_Toggle button in the page header whose text is "Light mode" while Dark_Theme is on and "Dark mode" while Light_Theme is on, with `aria-pressed` true while Light_Theme is on.
2. WHEN the shopper presses the Theme_Toggle on any page, THE Virtual_Mart SHALL switch the Theme on the current page without reloading it.
3. WHEN the Theme changes, THE Virtual_Mart SHALL announce the new Theme once through the StatusAnnouncer ("Light mode on" or "Dark mode on"); THE Store_Page SHALL also speak it once through the Speech_Module, and THE Dashboard SHALL not speak it (Addendum A item A8).
4. WHEN the shopper says "switch to light mode" or "switch to dark mode" to the Store_Assistant, THE Turn_Handler SHALL recognize the command in code, with no model call, and THE Store_Page SHALL switch the Theme.
5. WHEN the shopper asks for the Theme that is already on, THE Store_Assistant SHALL say "Light mode is already on" or "Dark mode is already on" and change nothing.
6. THE Virtual_Mart SHALL remember the chosen Theme in the browser, and THE Login_Page, THE Setup_Page, THE Dashboard and THE Store_Page SHALL open in the remembered Theme, or in Dark_Theme when no Theme was chosen.
7. THE tokens.css file SHALL declare every Color_Pair of both Themes on every page (including the new Dark_Theme pairs of the Login_Page and Setup_Page) with a `contrast:` comment, and THE A11y_Script SHALL measure each declared pair.
8. THE A11y_Script SHALL fail when any text Color_Pair of either Theme is below 4.5:1, any large-text pair below 3:1, or any border, focus or icon pair below 3:1 (WCAG 2.1 AA).
9. THE Light_Theme body text Color_Pairs SHALL reach at least 7:1 (WCAG AAA target), and THE A11y_Script SHALL list each body text pair below 7:1 as a warning.
10. THE Light_Theme SHALL show every state (selected tab, coupon applied, allergen warning, channel on, room full) by text or shape as well as color, as Dark_Theme does.

### Requirement 11: More products and coupons (F3)

**User Story:** As a shopper, I want more products to choose from, so that the store feels real and allergy warnings are tested on more foods.

#### Acceptance Criteria

1. THE Catalog SHALL hold 30 products: the 10 existing products and 20 new products.
2. THE Catalog SHALL have at least one product in each of the 9 Catalog_Categories.
3. THE Catalog SHALL contain, across all 30 products, at least one product labeled with each of the 12 Priority_Allergens.
4. EACH new product SHALL have a real CNF_FoodID and nutrition per 100 g taken from the CNF data for that FoodID.
5. EACH new product's allergen labels SHALL use only Priority_Allergens names and SHALL record their source (the product recipe and the Health Canada list).
6. EACH new product SHALL have a fictional house brand; THE Catalog SHALL contain no real brand names.
7. THE Catalog SHALL hold 6 new coupons on new products, each expiring between February 1, 2027 and March 31, 2027.
8. THE new products and coupons SHALL be added by a new D1 migration that inserts rows and leaves the existing 10 products and 6 coupons unchanged.
9. BEFORE the new migration is applied to the live D1 database, THE operator SHALL back up the live D1 database into .spike-out/backups/.

### Requirement 12: New product pictures (F3)

**User Story:** As a sighted shopper, I want every new product to have a picture that matches the existing look, so that the cards look consistent.

#### Acceptance Criteria

1. THE Image_Script (scripts/art/gen-products.mjs) SHALL generate one Product_Picture for each of the 20 new products, as a 512 x 512 pixel JPEG.
2. EACH new Product_Picture SHALL match the studio look and dark-slate background of the existing Product_Pictures.
3. EACH new Product_Picture SHALL contain no text, letters, numbers, logos or real brand marks.
4. THE Image_Script SHALL use FLUX.1 schnell on Workers AI, as for the first 10 pictures (user decision, superseding the earlier "no FLUX" plan), and no 3D rendering. Migration 0006_product_images.sql links the pictures to the products.
5. THE 10 existing FLUX.1 schnell Product_Pictures SHALL stay unchanged.
6. THE public/products/manifest.json file SHALL record, for each new Product_Picture, the Image_Script name, the model, the date and the licence.

### Requirement 13: Block party link to the Dashboard (F4)

**User Story:** As a shopper who is in no room, I want a clear way to pick a room, so that I can talk with my neighbors.

#### Acceptance Criteria

1. WHILE the shopper is in no room, THE Block_Party_Tab SHALL show a large link "Go to dashboard to select or create a room" as its first item after the tab heading.
2. WHEN the shopper activates the link, THE Virtual_Mart SHALL open the Dashboard with focus on the rooms heading.
3. WHILE the shopper is in a room, THE Block_Party_Tab SHALL hide the link.

### Requirement 14: Microphone selector (F5)

**User Story:** As a shopper with a headset or a second microphone, I want to choose which microphone Virtual Mart uses, so that it hears me and not the room.

#### Acceptance Criteria

1. THE Setup_Page and the Talk_Panel SHALL each show a Mic_Selector labeled "Microphone" that lists the microphones Chrome reports, by name.
2. WHEN the shopper chooses a microphone, THE Virtual_Mart SHALL use that microphone for the setup check and for the Store_Assistant (F) in that browser tab, and for the Block party (J) when the RealtimeKit SDK can select a microphone device.
3. THE Virtual_Mart SHALL remember the chosen microphone for the browser tab only, until the tab closes.
4. IF the chosen microphone is no longer available when a recording starts, THEN THE Virtual_Mart SHALL use the default microphone, select "Default microphone" in the Mic_Selector, and say "Your chosen microphone is not connected. Using the default microphone."
5. WHEN Chrome reports that a microphone was plugged in or removed, THE Mic_Selector SHALL update its list.
6. WHILE an F hold, a J hold or a press-to-talk button is on, THE Mic_Selector SHALL be disabled and SHALL say "Stop talking to change the microphone."
7. IF the RealtimeKit SDK cannot select a microphone device, THEN THE Virtual_Mart SHALL use the default microphone for the Block party (J) only, and THE Talk_Panel SHALL show the text "The Block party uses your default microphone" next to the Mic_Selector.

### Requirement 15: Microphone permission change (F6)

**User Story:** As a shopper, I want Virtual Mart to notice when I change the microphone permission, so that I am told what to do next.

#### Acceptance Criteria

1. WHEN Chrome reports a microphone permission change while the Setup_Page is open, THE Setup_Page SHALL run the microphone check again at once (phase 1 Requirement 2.6).
2. IF the microphone permission changes from granted to any other state while the Store_Page is open, THEN THE Store_Page SHALL end any open voice call, leave the Block party voice chat and open the Setup_Page with the reason shown (phase 1 Requirement 4.2).
3. WHEN the Setup_Page or the Store_Page closes, THE Virtual_Mart SHALL remove its permission change listener.

### Requirement 16: Spoken "One moment." during slow answer checks (F8)

**User Story:** As a shopper, I want to hear that the store assistant is still working, so that I do not think it stopped.

#### Acceptance Criteria

1. IF an Answer_Classification has not returned 3 seconds after it started and nothing has been spoken yet in that turn, THEN THE Store_Assistant SHALL speak the Interim_Line once (phase 1 Requirement 7.12).
2. THE Store_Assistant SHALL speak the Interim_Line at most once per turn.
3. THE Turn_Handler SHALL start the 3-second timer only through the TimerRegistry, as a one-shot timer with a fixed 3-second cap.
4. WHEN the Answer_Classification returns, fails, times out or is canceled, THE Turn_Handler SHALL clear the 3-second timer.
5. WHEN the call ends, the socket closes or the tab is hidden, THE Turn_Handler SHALL clear the 3-second timer.

### Requirement 17: Bare "yes" right after products were shown (F9)

**User Story:** As a shopper, I want "yes" after a list of products to lead to a clear choice, so that the right product goes into my cart.

#### Acceptance Criteria

1. IF the shopper gives a Bare_Yes, no Pending_Proposal exists, and the Recent_Products hold 2 or more products, THEN THE Turn_Handler SHALL reply with a numbered choice written by code that names at most 3 of the Recent_Products with their prices (phase 1 Requirement 8.9).
2. IF the shopper gives a Bare_Yes, no Pending_Proposal exists, and the Recent_Products hold exactly 1 product, THEN THE Turn_Handler SHALL ask, in words written by code, "Add 1 <product>, <price>? Say yes or no." and make that the Pending_Proposal.
3. THE Turn_Handler SHALL change the cart only after the shopper says yes to a Pending_Proposal (ADR002); a Bare_Yes without a Pending_Proposal SHALL leave the cart unchanged.
4. IF the shopper gives a Bare_Yes, no Pending_Proposal exists, and the Recent_Products are empty, THEN THE Turn_Handler SHALL keep the existing behavior and ask what the shopper wants to add.
5. THE Turn_Handler SHALL pass every reply in this requirement through the Speech_Rewriter before speech.

### Requirement 18: Live microphone level meter (F10)

**User Story:** As a shopper, I want to see that the microphone hears me while I talk, so that I know my words are getting through.

#### Acceptance Criteria

1. WHILE an F hold or the gold press-to-talk button is on, THE Store_Page SHALL show a Level_Meter in the Talk_Panel (phase 1 Requirement 11.3).
2. WHILE the Level_Meter is shown, THE Store_Page SHALL show a text equivalent next to it: "Microphone level: good", "Microphone level: low" or "Microphone level: silent".
3. WHILE an F hold is active, THE Level_Meter text SHALL not be sent to the screen reader as a live announcement (phase 1 Requirement 12.5).
4. WHEN the recording ends, THE Store_Page SHALL stop measuring the level and hide the Level_Meter.
5. THE Level_Meter SHALL stop measuring when the tab is hidden.

### Requirement 19: Setup failure drawings and technical details (F11)

**User Story:** As a shopper whose microphone fails, I want a picture of what to do and the exact error for a helper, so that the problem gets fixed.

#### Acceptance Criteria

1. THE Setup_Page SHALL have one Failure_Drawing for each of the six Failure_Causes (phase 1 Requirement 2.3).
2. EACH Failure_Drawing SHALL be drawn for Virtual_Mart and SHALL contain no third-party logos or trademarks.
3. EACH Failure_Drawing SHALL have a text alternative that the fix steps already cover, and SHALL use only declared Color_Pairs.
4. WHEN the microphone check fails, THE Setup_Page SHALL show a closed Technical_Details area labeled "Technical details" that shows the browser's error name and message when opened (phase 1 Requirement 2.4).
5. THE Technical_Details area SHALL open and close with Enter and Space and SHALL report its open or closed state to screen readers.

### Requirement 20: Setup focus and a clean login page (F12)

**User Story:** As a keyboard or screen reader user, I want focus to land in the right place, so that I hear where I am at once.

#### Acceptance Criteria

1. WHEN the Setup_Page opens, THE Setup_Page SHALL move focus to its h1 heading.
2. WHEN the Setup_Page moves to a later step, THE Setup_Page SHALL move focus to that step's main button.
3. WHEN the Login_Page loads in a browser that is not signed in, THE Login_Page SHALL log zero errors in the Chrome console before sign-in.
4. THE Session_API SHALL keep answering 401 to calls that are not signed in.

### Requirement 21: Cost safety (all features)

**User Story:** As the operator, I want every new timer and connection capped, so that there are no bill shocks (PRD01 D37).

#### Acceptance Criteria

1. THE Virtual_Mart SHALL create every new timer and alarm as a one-shot with a fixed cap, through the TimerRegistry (in the browser or in a Durable Object) or a single one-shot alarm on the server, with no `setInterval`, no self-rescheduling alarm and no uncapped retry (cost rules COST-1 to COST-6).
2. THE Virtual_Mart SHALL clear every new timer on every exit path: success, error, cancel, call end, socket close, tab hidden and page close.
3. THE Virtual_Mart SHALL mark every new keep-awake call with a `// cost-cap:` comment that names what ends it.
4. BEFORE each deploy of this work, THE operator SHALL run the Cost_Auditor and fix every finding marked as a blocker.
5. AFTER each deploy of this work, THE operator SHALL check Durable Object duration and RealtimeKit minutes for the test window.
6. THE `pnpm run verify` command SHALL pass, including the cost-guard power script.

### Requirement 22: Accessibility checks (all features)

**User Story:** As a blind or low-vision shopper, I want every changed page to work by keyboard and screen reader.

#### Acceptance Criteria

1. THE oxlint jsx-a11y rules and the A11y_Script SHALL pass (`pnpm run verify`).
2. THE axe-core scan (scripts/e2e/a11y-scan.mjs) SHALL report 0 violations on each of the Login_Page, Setup_Page, Dashboard (with and without a Private_Room), Store_Page and Checkout_Screen, once in Dark_Theme and once in Light_Theme.
3. AFTER the UI changes and before the video is recorded, THE operator SHALL run the A11y_Reviewer for a keyboard walk of every changed page on the Live_Site and fix every finding.
4. WHEN a control that has focus is removed or hidden by this work (for example the Block party link or a closed form), THE Virtual_Mart SHALL move focus to the next sensible control and never to the page body.
5. THE Virtual_Mart SHALL send live announcements only through the StatusAnnouncer, speech only through the Speech_Module, and global key handling only through push-to-talk.ts (rules VA-1 to VA-3).

### Requirement 23: Property-based tests

**User Story:** As the operator, I want properties to check the rules on many generated inputs, so that bugs that example tests miss are caught.

#### Acceptance Criteria

1. THE unit test project SHALL include fast-check properties for the Code_Normalizer: every accepted spelling of one Postal_Code gives the same result, the result is idempotent, and every ZIP+4 gives its first 5 digits.
2. THE unit test project SHALL include fast-check properties for the Distance_Calculator: zero for the same point, symmetric, and the N, S, E and W points at 10 km from any center in Ontario or California.
3. THE worker test project SHALL include fast-check properties for the room rules, run against the Registry in the Workers runtime: at most one Room_Place per username, at most 5 per room, Non_Invitees never admitted, adding to an Allowlist never moves anyone, and a Checked_Out_Place blocks any other room until its Room_Hour ends.
4. THE unit test project SHALL include fast-check properties for the Bare_Yes rule: the cart is unchanged after a Bare_Yes with no Pending_Proposal, and the reply depends only on the count of Recent_Products (0, 1, 2 or more).
5. THE unit test project SHALL include fast-check properties for Theme commands: the switch phrases map to the right Theme, and other requests are not taken as Theme commands.
6. THE property generators SHALL produce arbitrary values (arbitrary usernames, Allowlists, room states, product lists and code spellings), not only fixed test data.

### Requirement 24: Online tests on the Live_Site

**User Story:** As the operator, I want the new features tested on the real site, so that local results do not hide real problems (PRD01 D54).

#### Acceptance Criteria

1. AFTER each deploy of this work, THE operator SHALL confirm the live bundle with scripts/check-live.mjs.
2. THE online tests SHALL cover, on the Live_Site: creating a Private_Room, an Invitee entering, a Non_Invitee refused, the one-room-at-a-time rule, the Theme_Toggle in both Themes on the Login_Page, Setup_Page, Dashboard and Store_Page, the 30-product catalog, the Block party link, and the Setup_Page focus.
3. THE online tests SHALL write all output inside .spike-out/.
4. THE online room tests SHALL use test usernames that hold no Checked_Out_Place.

### Requirement 25: Documents kept in sync

**User Story:** As the operator, I want the decisions written where the project keeps them, so that the docs match the code.

#### Acceptance Criteria

1. WHEN a decision in this spec is built or changed, THE operator SHALL update PRD01 (decisions and checklist) and ADR001 (tech stack and cost rules) in the same step.
2. THE operator SHALL record every new data source, dependency and asset licence in PRD01 or ADR001 before use.
3. THE work for this spec SHALL make no edits in .kiro/evidence/.

## Rules check

Each line below was read from scratchpad/hard-rules.md on 2026-11-11 and is quoted exactly.

| Item | Rule (quoted, with line number) | What this spec does |
|------|-------------------------------|---------------------|
| Data licences (Statistics Canada FSA file, US Census Gazetteer, CNF) | Line 84: "Third Party Integrations: If a Project integrates any third-party SDK, APIs and/or data, Entrant must be authorized to use them in accordance with any terms and conditions or licensing requirements of the tool." | Requirement 2.8 and 2.9 record each licence before use; Requirement 3 gives the credits the licences ask for |
| Third-party trademarks | Line 99, under line 95 "The video portion of the Submission:": "must not include third party trademarks, or copyrighted music or other material unless the Entrant has permission to use such material." | This rule is about the video. Using fictional brands in the whole app (Requirement 11.6, 12.3, 19.2) is our own choice that goes further (PRD01 section 2), not a rule |
| Project available through judging | Line 129: "The Entrant must make the Project available free of charge and without any restriction, for testing, evaluation and use by the Sponsor, Administrator and Judges until the Judging Period ends." Line 14: "Judging Period: December 16, 2026 (1:00 pm Pacific Time) – January 29, 2027 (1:00 pm Pacific Time)" | New coupons expire February to March 2027 (Requirement 11.7), after the Judging Period ends. Private_Room meetings are never deleted (Requirement 9.3) |

## Out of scope

- Feature 7, AI Search: dropped by the user. Product search stays the in-code search from phases 1 and 2.
- 3D store mode.
- Postal codes outside Ontario and ZIP codes outside California.
- A paid or remote geocoding service, map tiles or a map library.
- Using distance to allow or refuse room entry.
- Passwords for Private_Rooms, removing a username from an Allowlist, and deleting Room_Meetings.
- Family viewers (PRD01 D91, LATER).
- Changes to the 10 existing products, their coupons and their FLUX.1 schnell pictures.

## Decisions confirmed by the user (2026-11-19)

1. A Private_Room lives for one Room_Hour from creation and then closes (Requirement 4.7). Example: Ana creates "Ana's family" at 2:05 pm; it ends at 3:05 pm and disappears from every Dashboard; Ana may then create a new one, which reuses her Room_Meeting.
2. A Non_Invitee sees a card with only "Invite only" and the Creator's username (Requirement 5.8).
3. An Allowlist accepts any username that passes the username rule, also one that has not signed in yet (Requirement 5.1).
4. Room names are 3 to 40 characters (Requirement 4.3).
5. Light and dark mode are offered on every page: Login_Page, Setup_Page, Dashboard and Store_Page, including the Checkout_Screen. Dark_Theme stays the default, and the remembered choice applies on all pages (Requirements 10.1, 10.2, 10.6, 22.2). This replaces the earlier assumption of the Dashboard and Store_Page only.
6. The Catalog has 9 Catalog_Categories: Produce; Dairy; Dairy and eggs; Bakery; Pantry; Dairy alternatives; Meat and fish; Frozen; Snacks. "Dairy" stays its own category; 2% Milk and Old Cheddar Cheese do not move, and the 10 existing products stay unchanged (Requirements 11.2, 11.8).
7. The level meter is required for the store assistant channel (F and the gold button), as in phase 1 Requirement 11.3, not for the Block party.
8. At most 4 Invitees at creation, so the room holds 5 with the Creator (Requirements 4.2, 4.9).
9. If the RealtimeKit SDK cannot select a microphone device, the Block party (J) uses the default microphone and the Talk_Panel says so next to the Mic_Selector (Requirement 14.7). The F channel and the setup check always use the chosen microphone.
10. Removing a username from an Allowlist is out of scope; rooms simply lapse at the end of their Room_Hour (see Out of scope).

## Addendum A: refinements made while building (as built, live at the Live_Site)

These changes were made during implementation and testing with the user. Where they differ from a requirement above, the addendum wins.

- **A1 Rooms by city and curated area.** The 4 fixed Toronto rooms are replaced. The Dashboard has Step 1 a Toronto / San Francisco switcher, Step 2 a select of curated areas (6 Toronto FSAs, 5 San Francisco ZIPs; CURATED_AREAS in src/shared/rooms.ts), Step 3 a Public / Private select. Public_Rooms (ids `pub_<area>_<time>`) are created on demand; there are no empty preloaded rooms. Free-text postal and ZIP entry is not shown.
- **A2 Public room 10 km guard.** A new Public_Room is refused in the same area or within 10 km (PUBLIC_ROOM_OVERLAP_KM) of an open Public_Room; the message names that room so the shopper enters it. Private_Rooms are not limited by distance.
- **A3 Reusable meetings.** Up to 11 public-area RealtimeKit meetings (table area_meetings) and up to 15 per-creator private meetings (table user_meetings) are created once and reused; none are deleted.
- **A4 Leaving the voice chat (Option 2B).** The browser mutes at once on J release and leaves RealtimeKit after 2 seconds (ROOM_AFTER_RELEASE_MS, one-shot, cleared on a new J press); the server also removes the participant (kick) on POST /api/room/leave and when it closes an idle socket. Then "Block party off." is announced and "block party disabled" spoken.
- **A5 Microphone setup (Option 1B).** Setup is driven by the microphone permission: a returning shopper whose permission is granted skips Setup and goes to the store; a "Test microphone" link opens Setup on demand.
- **A6 Store details.** The store chat persists across visits and is cleared when an order is placed; the tax line reads "Tax (13%)"; room times show ET and PT; product lists have a "Show all" button; scrollbars are always visible.
- **A7 Live address.** The site runs at https://virtual-mart.phenomleads.com (custom domain in wrangler.jsonc).
- **A8 Dashboard is silent.** The Dashboard announces through the StatusAnnouncer only and never speaks with browser speech (ThemeToggle speak={false}), so it never talks over VoiceOver or NVDA. The Store_Page keeps its spoken cues.
- **A9 Product pictures.** The 20 new pictures were generated with FLUX.1 schnell (scripts/art/gen-products.mjs, migration 0006_product_images.sql) so they match the first 10 (Requirement 12).
