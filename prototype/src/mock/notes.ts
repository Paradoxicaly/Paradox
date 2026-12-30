// Forty notes of the developer who runs Ferrywell and keeps a garden. The screen shows
// the title, so a body starts below it. A paragraph is one line, as an editor writes it.

import type { Note } from '../model'

export const notes: Note[] = [
  {
    id: 'seat-holds',
    title: 'Seat holds',
    folder: 'Ferrywell',
    ago: 44,
    body: `---
tags: [checkout, decisions]
aliases: [Holds]
---

## The server owns the clock

A seat is held for ten minutes. The page counts down, and only the server decides when the hold is over. See [[Refund rules]] for the other place where a minute decides about money.

For every hold the server stores one time, the moment it ends. Whenever somebody asks about a seat, it compares that time with its own clock. If the time has passed, the seat is free, and the answer already says so.

[holds.ts, the end of a hold](paradox://code/src/server/holds.ts?in=remaining)

Nothing cleans up in the background. A hold that nobody asks about can lie in the table for a week and does no harm, because the first question about it removes it. A job that runs every minute would be one more thing that can stop without anybody noticing.

> [!decision] Ten minutes, for everybody
> Five were too short, people get up and look for their card. With fifteen, the last seats on a Friday looked sold to everyone who came later. One number in one place, and no exceptions for single boats.

## Why not trust the page?

A laptop that slept for an hour still shows nine minutes. A page can be closed, asleep, open twice or an hour behind, and none of that may decide who gets a seat.

| What happens | What the page does | What the server does |
|---|---|---|
| The tab is closed | Nothing, it is gone | Frees the seat when the time is over |
| The laptop sleeps | Shows an old time | Frees the seat when the time is over |
| Somebody pays too late | Sends the payment | Refuses before the card is charged |
| Two people choose B12 | Shows it as free to both | Gives it to the first and tells the second |

The page may still count. People need to see that time is running, and a number that jumps when the laptop wakes up is honest. It only must not act on what it counted. At zero it asks the server which seats are free now.

[Seat holds, all tests](paradox://check/holds)

## Still open

- Can staff extend a hold? When a group pays in cash at the counter, ten minutes are not enough.
- What does the second tab say when the first one has already paid? "This seat is gone" is true and still wrong.
- [ ] After a month, look at how many holds end without a ticket
`,
  },
  {
    id: 'refund-rules',
    title: 'Refund rules',
    folder: 'Ferrywell',
    ago: 55,
    body: `---
tags: [money, decisions]
aliases: [Refunds]
---

What somebody gets back who cancels a ticket. The money goes back the way it came: to the card, or out of the drawer at the counter.

| When the ticket is canceled | Passenger gets back |
|---|---|
| Until two hours before departure | Everything |
| From then until the boat leaves | Half |
| After the boat has left | Nothing |
| The operator cancels the crossing | Everything, without asking |

The night boat to Tolsand has twelve hours instead of two. Nobody decides at seven in the evening to spend the night at sea, so a seat that comes back late stays empty.

## Why two hours

A seat is worth something as long as somebody can still buy it. I looked at the four Fridays in November: 61 tickets for the 17:30 were sold on the day itself, and 48 of them more than two hours before departure. After that we mostly sell to people who are already standing on the quay.

So before the two hours a cancellation costs the operator almost nothing, and after them it costs most of a seat. That is the whole reason for the step in the middle. It is not a punishment, and we should never write it like one.

> [!decision] One step, not a scale
> We had 75, 50 and 25 percent on paper. Nobody at the counter could say the right number without looking it up. "Half" is a sentence that people accept.

## Cases we argued about

- **Missed the boat.** Not a cancellation. The crew puts people on the next one if there is room. That is their decision, and we do not build it.
- **Bad weather.** If the boat does not sail, everybody gets everything. If it sails and somebody is afraid of the waves, the table applies. See [[Storm days]].
- **One child less.** A ticket is canceled as a whole. They cancel it, get the money and book again. Inside the two hours that costs them half, and it is the most unfair line in this note.

## For whoever builds it

- The limit is a time on the server, like the end of a hold in [[Seat holds#The server owns the clock|Seat holds]]. The page only shows it.
- At exactly two hours before departure the window is closed. One rule for the limit, and a test that stands on it.
- The window belongs to the crossing. Otherwise the night boat becomes an \`if\` in the code, and the next exception a second one.
- An amount that cannot be halved is rounded up for the passenger. It is one cent, and it saves a phone call.

[Refund window](paradox://session/refund-window)

> [!question] May the counter give everything back inside the two hours?
> Today they cannot. Somebody with a sick child stands at the window, and the only way is cash from the drawer, which is then missing in the evening.
`,
  },
  {
    id: 'time-zones',
    title: 'Time zones',
    folder: 'Ferrywell',
    ago: 204,
    body: `---
tags: [time, decisions]
aliases: [Long day]
---

Wennick, Hethersay and Varnsey share a clock. Tolsand is one hour ahead. It sounds like a detail, and it has cost me more evenings than the payments.

## Three kinds of time

We mixed these up twice. Since then every value in the code is one of them, and its name says which.

| Kind | Looks like | Where it lives |
|---|---|---|
| A moment | 1797535800000 | The database |
| A clock on a quay | 19:30 | Paper and page, always as text |
| A day | 2026-12-17 | The date field, the reports |

A moment can be compared, a clock can be read, and a day can be chosen from a calendar. None of them can do the job of another one.

## The night boat

The Tolsand Trader leaves Wennick at 21:30 and needs 9 hours and 40 minutes. What does the clock in Tolsand show when it arrives?

| Night | Leaves Wennick | Arrives in Tolsand |
|---|---|---|
| Nearly every night | 21:30 | 08:10 |
| 24 October, the clocks go back | 21:30 | 07:10 |
| 27 March, the clocks go forward | 21:30 | 09:10 |

The boat always needs the same time. Only the clocks move, and they move while it is at sea.

So the server works with moments and turns them into text at the very end, with the zone of the harbor where somebody will read it. The page never converts anything. It would use the clock of the person who books, and that person may be sitting in a third country.

## A day does not have 24 hours

Two days a year have 23 or 25. This line is wrong on both:

\`\`\`ts
const end = start + 24 * HOUR
\`\`\`

Ask the calendar for the next day, and then ask the zone when that day begins:

\`\`\`ts
const tomorrow = Temporal.PlainDate.from(day).add({ days: 1 })
const end = tomorrow.toZonedDateTime(zone).epochMilliseconds
\`\`\`

The mistake hides well. In October it swallows whatever leaves after 23:00, on one single Sunday. By the time somebody asks, the day is over.

> [!decision] The boat at 00:10 belongs to the evening before
> A timetable day runs from four to four. Nothing sails at four in the morning, so no boat changes its day by accident. Everybody on the quay says "the last boat on Friday", and they are right.

[Midnight crossings](paradox://session/midnight)

## Still open

- A season ticket that ends on 31 March also covers the 00:10 that night. I like that. Nobody has told the operators yet, see [[Season tickets]].
- Does the passenger list of the night boat belong to the day it leaves or the day it arrives? Both crews say "ours".
`,
  },
  {
    id: 'winter-timetable',
    title: 'Winter timetable',
    folder: 'Ferrywell',
    ago: 1500,
    body: `---
tags: [timetable, operators]
---

Valid from Friday, 1 January to Saturday, 27 March. On the Sunday after that the clocks change, and the spring timetable begins with them. That way no timetable has to survive a day with 23 hours, see [[Time zones#A day does not have 24 hours|Time zones]].

## What changes

The Brass Heron sails four times a day in each direction, on every day of the week. That makes 56 crossings a week instead of 74.

| From | Stays | Drops out |
|---|---|---|
| Wennick | 07:40, 11:30, 15:30, 19:30 | 05:20, 23:00, 23:20 |
| Hethersay | 06:30, 09:30, 13:30, 17:30 | 21:20, 00:10 |

The boat spends every night in Hethersay. The island gets the first boat in the morning and the last one home. The Second Kettle to Varnsey keeps its hours and stops at 18:10 instead of 20:40.

## A way back on the same day

This is the one promise we make. Somebody from Varnsey who has an appointment in Wennick must be able to sleep at home.

1. Varnsey 08:50, Hethersay 09:10
2. Hethersay 09:30, Wennick 10:25
3. Five hours in town
4. Wennick 15:30, Hethersay 16:25
5. Hethersay 18:10, Varnsey 18:30

It works, and only in this one way. When the 15:30 is canceled there is no second chance. So the 15:30 is the last boat we give up on a bad day, and it should say so on the plan in the harbor office.

## Before it goes live

Tickets are on sale until the end of February, and at the moment there is only one timetable. 23 tickets are for boats that this one drops, 14 of them for the 21:20.

- [x] Get the times from both operators
- [ ] Preview a whole week beside the current one
- [ ] Write to those 23 with a boat they can change to. Who does not like it gets everything back, see [[Refund rules]]
- [ ] Take a dropped boat out of the sale first, then wait ten minutes. Somebody may be paying for it right now, see [[Seat holds]]
- [ ] Ask about [[Ramp works in Varnsey]]. The harbor says "February" and not which week

> [!question] Do holiday crossings replace the weekday timetable, or come on top of it?
> The very first day is a holiday. Both operators sent a second list for it, and neither wrote what it means. The importer reads both kinds of file and adds them up, so on New Year's Day every boat would sail twice.

## What I would do differently

Start in September. The times were clear in October. Everything since then was about 23 people, one ramp and one holiday.
`,
  },
  {
    id: 'week-51',
    title: 'Week 51',
    folder: 'Ferrywell',
    ago: 12,
    body: `---
tags: [log]
---

Two things were left over from [[Week 50]]: seats that stay blocked, and fares that somebody types by hand. Both should be gone by Friday.

## Monday

- Last week people stood at the counter without their code, because our mail was gone. The counter can look for an address now. Not live yet, the server does not know who is asking.
- The [[Winter timetable]] starts on 1 January. In my head it was "some time in January".

## Tuesday

- Varnsey prints again. The printer cannot use the last centimeter of the paper, so we leave 12 mm free.
- The fare import is finished. The first file from Hethersay had nine rejected rows, all of them with a comma instead of a point.

## Wednesday

- The 19:30 to Hethersay left with eleven empty seats that the map showed as held. That is 92.40 on one evening, and I do not know how many evenings there were.
- Eleven scans from the 09:30 never arrived. Eleven again, and it has nothing to do with the seats. It took me an hour to believe that.
- A card was charged twice, nine seconds apart. Two clicks.

## Thursday

- [x] A hold ends on the server, see [[Seat holds]]
- [x] Find the eleven scans. They are gone for good, here is [[Offline scanners#What went wrong on Wednesday|what went wrong on Wednesday]]
- [ ] Decide what the nightly report does with a ticket that is scanned twice
- [ ] Put the half into docs/refunds.md, in the words of [[Refund rules]]
- [ ] Let the website open on the timetable day too

[Daily boarding totals](paradox://session/boarding-totals)

## What I take with me

Three mistakes this week had the same shape. A page, a scanner and a button each believed that something was done, because they had asked for it. The seat was not free, the scans had not arrived, and the first payment was still on its way.

So the question for every new feature is: who knows that this really happened, and who only hopes so? Whoever only hopes has to ask again. #decisions/habits
`,
  },
  {
    id: 'vehicle-fares',
    title: 'Vehicle fares',
    folder: 'Ferrywell',
    ago: 1270,
    body: `---
tags: [money, fares]
aliases: [Fares]
---

What a vehicle costs between Wennick and Hethersay. The Second Kettle to Varnsey only takes bicycles, so there is nothing to decide.

| Vehicle | One way | What is included |
|---|---|---|
| Bicycle | 3.00 | Nothing, the rider pays 8.40 as on foot |
| Motorbike | 14.00 | The driver |
| Car up to 5 m | 31.00 | The driver |
| Van up to 6 m | 44.00 | The driver |
| Every half meter more | 4.50 | Cars and vans, trailer included |

## The driver is part of the vehicle

No car comes aboard without somebody at the wheel, so its price includes one adult. Everybody else in it pays as on foot. This is the rule that people get wrong most often. Add the driver again, and a car costs 39.40.

Two adults and two children in a car of 4.30 m:

- Car with its driver: 31.00
- The second adult: 8.40
- Two children: 8.40
- Together 47.80 one way, and 86.04 there and back

There and back is always ten percent less than two single crossings.

## Length

From bumper to bumper, with the trailer. A started half meter counts in full.

| Vehicle | Length | One way |
|---|---|---|
| Car | 5.00 m | 31.00 |
| Car | 5.10 m | 35.50 |
| Car with a trailer | 7.90 m | 58.00 |
| Van | 6.80 m | 53.00 |

> [!note] Why half meters
> The crew packs the deck like a shelf, and half a meter is about what they can still use. A price for every centimeter would be more exact. It would also start a discussion about tow bars at every departure.

## One place for the price

[fares.ts, what a party pays](paradox://code/src/server/fares.ts?in=fare)

The checkout, the table on the website and the list at the counter have to ask this one function. Every time somebody copied a price out of it, the copy was wrong a few weeks later. The import from the spreadsheet fills in the rates and knows no rule.

## Still open

- A van there and a walk back. The price exists now, 47.16 with a van of 5.40 m. The form does not.
- Electric cars are heavier, not longer. The captain of the Brass Heron wants a limit by weight. I would rather ask for the weight than guess it from the model.
- [ ] Does a school with a minibus get the group price? Today it does not, see [[Group bookings]]
`,
  },
  {
    id: 'offline-scanners',
    title: 'Offline scanners',
    folder: 'Ferrywell',
    ago: 88,
    body: `---
tags: [gate, hardware]
aliases: [Scanners]
---

A hand scanner that types a code and presses Enter, on a cable to an old phone. It has to work where there is no signal, and under the ramp in Hethersay there is none.

## A scan is a note, not a question

The crew lets people aboard. The scanner decides nothing. It writes down three things and sends them when it can:

- the code, also when we never sold it
- the gate
- the time it was read, from the phone's own clock

That is why the gate never waits for us. With 140 people in line, two seconds for every answer would mean a boat that leaves five minutes late.

> [!decision] Never say no at the gate
> Without a signal a scanner cannot know whether a ticket is good. If it said no, it would be guessing, in front of a family with three suitcases. Wrong codes are looked at afterwards.

## What went wrong on Wednesday

Eleven scans from the 09:30 never arrived, and the screen said "Everything is sent". What happened, step by step:

1. The phone finds a weak signal and sends 24 scans.
2. The answer takes twenty seconds. Meanwhile eleven more people walk past.
3. The answer comes, and the phone empties its list. All 35.

It deleted what was in the list and not what it had sent. Now it takes away only what the server has confirmed, from the front, fifty at a time.

[Offline scanner sync](paradox://session/scanner-sync)

## The same scan twice

The other way round is just as common: the scans arrive, and our answer gets lost. Then the phone sends them again. So the server knows a scan by its gate, its time and its ticket, and stores it once.

A ticket that is read again three minutes later is something else. Somebody went back to the car for a coat, and that really happened. It stays in the list as a second line, and every report has to cope with it.

## How to test it

- [ ] Stand under the ramp and not beside it. Two meters decide
- [ ] Turn the phone off while it sends
- [ ] Set the clock of one phone ten minutes wrong
- [ ] Read a ticket for another boat. The crew does this about once a day

How long can it wait? I let 2,000 scans pile up, and nothing got slow. That is about three full days without a signal, and by then somebody will have called me. #gate/hethersay
`,
  },
  {
    id: 'week-50',
    title: 'Week 50',
    folder: 'Ferrywell',
    ago: 8400,
    body: `---
tags: [log]
---

- **Monday.** The card company was down until eleven. Nobody lost money, because we charge first and sell second, see [[Payment states]].
- **Wednesday.** [[Call with Hethersay]]. The list of wishes is longer than the list of problems, and that is new.
- **Thursday.** Fifteen percent off from ten people on.
- **Friday.** The names on the harbor map no longer run into each other.

One old report has the night boat in Tolsand at 07:10, and all the others say 08:10. That was the night of 24 October, and both are right. [[Long day]] explains it.

Not done: blocked seats, and the typed fares. Both move to [[Week 51]].
`,
  },
  {
    id: 'call-with-hethersay',
    title: 'Call with Hethersay',
    folder: 'Ferrywell',
    ago: 11400,
    body: `---
tags: [meeting, operators]
---

Wednesday, 9 December, forty minutes. The counter, one of the captains and me.

- They want to extend a hold when a group pays in cash. How often? "Once would do." Not decided.
- Nobody can explain the fares on the phone. They use a typed list from 2024, and three lines of it are wrong.
- The scanner is fine, except under the ramp.
- The captain wants the passenger list ten minutes before departure, on paper. "Paper does not need to be charged."

To do:

- [x] Send them the fares as they are in the program
- [ ] Ask what they say today when a hold has run out, see [[Seat holds#Still open]]

#operators/hethersay
`,
  },
  {
    id: 'payment-states',
    title: 'Payment states',
    folder: 'Ferrywell',
    ago: 14700,
    body: `---
tags: [money, checkout]
---

There are only three, and I want to keep it that way.

1. **Held.** No money yet. It ends by itself, see [[Seat holds]].
2. **Charged.** The card company has said yes, and we are saving the ticket. This takes a few milliseconds.
3. **Sold.** The ticket has a code. When it is canceled it gets a date, and it stays in the table.

> [!warning] The gap
> If the server stops between 2 and 3, the money is gone and nobody has a seat. It has not happened in 9,000 payments. We would only find out because somebody calls. A list of charges without a ticket, once a night, would be enough.
`,
  },
  {
    id: 'boarding-pass',
    title: 'Boarding pass',
    folder: 'Ferrywell',
    ago: 1700,
    body: `---
tags: [paper, gate]
---

Paper, 80 by 160 mm, black. What has to be on it, in the order in which somebody looks for it:

1. Where to and when, in the time of that harbor
2. The square for the scanner
3. The same code in letters, for wet paper
4. Seats, name, vehicle

What I left out: the price, our logo, and the sentence about luggage that nobody has ever read.

People fold it, and the square must still work. So nothing important may stand on the fold. Somebody typed an 8 for a B last week. The letters are larger now. How the square is read is in [[Offline scanners]].
`,
  },
  {
    id: 'harbor-names',
    title: 'Harbor names',
    folder: 'Ferrywell',
    ago: 42000,
    body: `---
tags: [operators, words]
---

| On the sign | In the data | What people say |
|---|---|---|
| Wennick | wennick | Town |
| Hethersay | hethersay | The island |
| Varnsey | varnsey | The small one |
| Tolsand | tolsand | Over there |

"The last boat from the island" always means Hethersay, even when somebody from Varnsey says it.

The printed timetable calls the first one Wennick Quay. On the card bill it is WENNICK QY, and two people have asked for their money back because they did not recognize it. One name everywhere would be cheaper than explaining three.
`,
  },
  {
    id: 'crossing-capacity',
    title: 'Crossing capacity',
    folder: 'Ferrywell',
    ago: 23000,
    body: `---
tags: [boats]
---

| Boat | Seats | On deck |
|---|---|---|
| Brass Heron | 148 | 22 cars, if all of them are short |
| Second Kettle | 48 | 10 bicycles |
| Tolsand Trader | 96 | 40 cars |

We count seats and not the deck. So far the crew has always found a way, but on the last Friday in August three cars stayed on the quay with a valid ticket.

Meters of lane would be the honest unit. We already ask for the length of a vehicle to work out its price, and then we throw it away. See [[Vehicle fares#Length]].

> [!question] Stop selling at 90 percent, or when the lanes are full?
`,
  },
  {
    id: 'group-bookings',
    title: 'Group bookings',
    folder: 'Ferrywell',
    ago: 9900,
    body: `---
tags: [operators, fares]
---

A school wants to cross on 12 March, 47 children and 4 adults. What breaks?

- The price is fine. Fifteen percent less, 196.35 for all of them.
- Choosing 51 seats one by one took me eleven minutes. Then somebody else had one of them, and the map threw away all 51. A hold is all or nothing, see [[Seat holds]].
- One name on the ticket, and 51 people on the passenger list. For children the crew wants real names.

The smallest thing that helps is a button for "the next 51 free seats". The names can come later by mail.
`,
  },
  {
    id: 'season-tickets',
    title: 'Season tickets',
    folder: 'Ferrywell',
    ago: 206,
    body: `---
tags: [fares, operators]
---

214 people have a paper card with a number, and most of them travel between Hethersay and Wennick. They still queue for a free ticket every morning.

> [!decision] A card of its own, not a ticket
> A ticket is a seat on one boat. A season ticket is a right to travel. If both live in one table, every list needs an exception.

- The numbers on the paper cards stay.
- A card holds no seat. That will hurt on a full boat, so far only the 06:30 on Mondays.
- The 00:10 counts as the evening before, see [[Time zones]].

[Season ticket lookup](paradox://session/season-tickets)
`,
  },
  {
    id: 'release-checklist',
    title: 'Release checklist',
    folder: 'Ferrywell',
    ago: 21600,
    body: `---
tags: [release]
---

- [ ] Every migration ran once on a copy of real data
- [ ] \`pnpm test\` passes, and nobody skipped a test "for now"
- [ ] A crossing after midnight, booked by hand
- [ ] One pass from the worst printer we know, which is the one in Varnsey
- [ ] One refund inside the two hours and one before
- [ ] Scanner: signal off, ten scans, signal on
- [ ] It is not Friday. The 17:30 is when everybody books

It takes forty minutes. I skipped it once for a typo, and the typo was in a migration. The next release waits for the [[Winter timetable]].
`,
  },
  {
    id: 'support-questions',
    title: 'Support questions',
    folder: 'Ferrywell',
    ago: 18700,
    body: `---
tags: [operators, support]
---

November, the most frequent first:

1. Where is my ticket? (31)
2. Can I take the earlier boat? (19)
3. I have the wrong day (14). Nine of these were the 00:10
4. When does my money come back? (12)
5. Does my dog need a ticket? (6)

Number 1 is our mail in the spam folder. Number 3 will be gone with the [[Time zones|timetable day]]. For number 4 there is a good answer in a document that only operators read: three to five working days. It belongs on the page.

The dog travels free. That is not written anywhere either.
`,
  },
  {
    id: 'pricing',
    title: 'Pricing',
    folder: 'Ferrywell',
    ago: 30400,
    body: `---
tags: [business]
---

A fixed price for each boat and month, and no share of the tickets. A share sounds fair, and it makes us count somebody else's money.

- A small operator has one boat, 2,100 tickets a month in summer and 300 in winter.
- 120 a month for a boat would pay for the server and one day of support.
- Winter is the problem. Half price from November to March?

> [!question] What does the second year cost?
> The first year is mostly setting up, see [[Operator handover]]. If the second one costs the same, they will ask why, and I don't have a good answer yet.
`,
  },
  {
    id: 'operator-handover',
    title: 'Operator handover',
    folder: 'Ferrywell',
    ago: 26100,
    body: `What a new operator needs before the first boat. The first one took us three days, the second one six hours.

- [ ] Their harbors and zones, see [[Harbor names]]
- [ ] One complete week of crossings, from their paper and not from memory
- [ ] Seats on every boat, counted aboard
- [ ] Fares in a spreadsheet. The import says what is wrong with a row
- [ ] Two printed passes, read at the gate in the rain
- [ ] Somebody who may cancel a crossing, and a second person for when the first one is asleep

The last point is the one that everybody forgets. See [[Storm days]].
`,
  },
  {
    id: 'kiosk-tablets',
    title: 'Kiosk tablets',
    folder: 'Ferrywell',
    ago: 36500,
    body: `---
tags: [ideas, hardware]
---

A tablet on the quay in Varnsey, because the counter there closes at four. I tried it with a borrowed one, one afternoon in November:

- Wet gloves do not work. Wet fingers work half the time.
- With the sun behind you the screen is a mirror.
- Two children held every seat on the 15:00, and nobody else could buy one for ten minutes. See [[Seat holds]].

So: large buttons, no seat map, six people at most. And the first thing it has to do well is to forget. The next person must not find somebody else's name in the form.

Not before summer.
`,
  },
  {
    id: 'words-we-use',
    title: 'Words we use',
    folder: 'Ferrywell',
    ago: 33000,
    body: `---
tags: [words]
---

One word for one thing, in the code, on the page and on the phone.

- **Crossing:** one boat, once, in one direction. Not "trip", because a trip has a way back.
- **Route:** two harbors. The same in both directions.
- **Party:** everybody on one ticket.
- **Hold:** seats that nobody else can take for ten minutes, see [[Seat holds]].
- **Ticket:** a hold that was paid.
- **Scan:** a code that was read at a gate, see [[Offline scanners]].
- **Passenger list:** who should be aboard. The code says \`manifest\`, because the crews do.

Forbidden: "reservation". Three people used it for three different things.
`,
  },
  {
    id: 'ideas',
    title: 'Ideas',
    folder: 'Ferrywell',
    ago: 12900,
    body: `---
tags: [ideas]
---

- A text message when the boat is late. Twelve cents each, so only for people who are already on the way
- Tomorrow's wind beside the timetable
- "The same as last time" for people who cross every week
- Swap seats with a stranger. No
- Let the crew mark a broken seat from the boat. Today they call me
  - needs a login for the crews first
  - and somebody who repairs the seat
- Freight without a passenger: parcels, a mattress, once a goat

The goat was real. It traveled as a bicycle.
`,
  },
  {
    id: 'data-we-keep',
    title: 'Data we keep',
    folder: 'Ferrywell',
    ago: 28800,
    body: `---
tags: [privacy]
---

| What | Why | How long it should stay |
|---|---|---|
| Name and seat | The passenger list | 30 days |
| Email address | The ticket and changes to it | Until the boat has left |
| Vehicle | The price | 30 days |
| Scans | Who was aboard | One year |

"Should", because today we delete nothing. Card numbers never reach us, we only get a reference.

- [ ] Delete names after 30 days, and keep the counts for the reports
- [ ] Ask both operators how long they have to keep passenger lists. One said five years. The other one said "until the folder is full"
`,
  },
  {
    id: 'storm-days',
    title: 'Storm days',
    folder: 'Ferrywell',
    ago: 19300,
    body: `---
tags: [operators, decisions]
aliases: [Canceled by weather]
---

The captain decides, usually around six in the morning, and nobody argues.

1. The operator cancels the crossing. Everybody gets everything back without asking, see [[Refund rules]].
2. A line at the top of the timetable. People on the quay do not read mail.
3. The counter calls the ones with a vehicle. They need the longest to turn around.

On 3 December five crossings fell out at once. 212 people, and the phone in Hethersay rang until noon.

> [!question] Can people move to the next day instead of canceling?
> Most of them want to travel. They do not want their money.
`,
  },
  {
    id: 'seed-starting',
    title: 'Seed starting',
    folder: 'Potting Shed',
    ago: 5800,
    body: `---
tags: [garden, sowing]
aliases: [Sowing]
---

Most of what went wrong on my windowsill was hurry. Seedlings do not need a head start. They need light, and in February there is none.

## Count back from the last frost

The last frost in this garden is around 12 May, see [[Frost dates]]. Everything else follows from that day.

| Plant | Weeks before | Sow on | Likes | Up after |
|---|---|---|---|---|
| Chili | 11 | 24 February | 26 °C | 10 to 20 days |
| Leek | 10 | 3 March | 16 °C | 14 days |
| Celeriac | 9 | 10 March | 20 °C | 14 to 20 days |
| Tomato | 7 | 24 March | 23 °C | 6 to 10 days |
| Lettuce | 5 | 7 April | 15 °C | 5 days |
| Cucumber | 3 | 21 April | 25 °C | 5 days |
| Runner bean | 0 | 12 May | Outside | 10 days |

The calendar in the program has the same dates and tells me on the day.

## Depth, light, water

- **Twice as deep as the seed is thick.** For a bean that is a knuckle, for celeriac it is nothing at all. Press celeriac onto the soil and leave it uncovered. It needs light to start.
- **Lettuce sleeps when it is warm.** Above 25 °C it simply waits. I sowed it four times beside the heater before I read that.
- **Warm until they are up, then cool.** As soon as there is something green, move it to a place with 16 to 18 °C. Warm and dark makes long thin stems, and those fall over in the first wind.
- **Water from below.** Put the tray into two fingers of water for ten minutes. Stems start to rot where the soil is always wet on top.

> [!note] How to see that it is too dark
> Hold a hand over the pot at noon. A shadow with a sharp edge is enough light. Without an edge the plant is only guessing where the sun is.

## Moving up, moving out

1. When the first real leaves show, every plant gets its own pot. Hold it by a leaf and never by the stem. It can grow a new leaf.
2. Tomatoes go in as deep as their lowest leaves, because they grow roots from the stem. Celeriac does not. Its heart has to stay above the soil.
3. One week of getting used to the outside. Two hours on the first day, longer every day, and no full sun at the start.
4. Then out into the bed: lettuce on 12 May, leek and celeriac a week later, tomatoes on 26 May, cucumbers on 2 June.

## 2027

- [ ] Order chili and celeriac in January. Last year both were sold out in March
- [ ] Twelve tomatoes. I know that I will sow forty
- [ ] Write the date on every label. "The red one" is not a variety

What I gave up on is in [[What failed in 2026]], and where everything goes is in [[Bed plan 2027]].
`,
  },
  {
    id: 'bed-plan-2027',
    title: 'Bed plan 2027',
    folder: 'Potting Shed',
    ago: 16900,
    body: `---
tags: [garden, plan]
---

| Bed | 2026 | 2027 |
|---|---|---|
| North, 480 by 120 cm | Leek | Beans, lettuce |
| South, 480 by 120 cm | Tomato, lettuce | Leek, celeriac |
| Greenhouse, 300 by 90 cm | Cucumber | Tomato, chili |

Never the same family twice in the same place. Tomato and chili are one family, so in 2028 the greenhouse needs something else.

With shifted rows 284 leeks fit into one bed, instead of 256. Nobody eats 284 leeks. Half a bed is enough, and the other half is for the celeriac that failed this year. Dates are in [[Seed starting]].
`,
  },
  {
    id: 'frost-dates',
    title: 'Frost dates',
    folder: 'Potting Shed',
    ago: 38200,
    body: `---
tags: [garden, weather]
---

The garden lies in a hollow. On clear nights it is two degrees colder than the forecast says.

| Year | Last frost | First frost |
|---|---|---|
| 2023 | 9 May | 14 October |
| 2024 | 22 April | 3 November |
| 2025 | 12 May | 20 October |
| 2026 | 6 May | 28 October |

I plan with 12 May, the latest of the four. That is careful, and in most years it costs me a week. A week is cheaper than forty tomatoes.

The old rule from the village says "not before the middle of May". It took me four years of writing things down to find out the same.
`,
  },
  {
    id: 'what-failed-in-2026',
    title: 'What failed in 2026',
    folder: 'Potting Shed',
    ago: 44600,
    body: `---
tags: [garden, log]
---

- **Lettuce in June.** It flowered after nine days. Next time in the shade of the beans, or not at all.
- **Cucumbers.** Planted out on 14 May because it was so warm, and four nights later we had 3 °C. They stood still until July.
- **Celeriac.** The size of a walnut. Too dry in August, when I was away for two weeks.
- **Labels.** Three kinds of tomato, and all of them are called "tomato".

What went well: the leeks. I did nothing for them. There is something to learn here, see [[Seed starting]].
`,
  },
  {
    id: 'compost',
    title: 'Compost',
    folder: 'Potting Shed',
    ago: 61000,
    body: `Two parts brown, one part green, and turn it when it smells. Everything else is religion.

- Brown: leaves, straw, cardboard without print
- Green: cut grass, coffee, the outer leaves of the leeks
- Never: bindweed, cooked food, tomato plants with brown spots

In May the heap reached 58 °C, after I had finally watered it. Dry is the usual reason when nothing happens. Squeeze a handful: one drop is right, a trickle is too wet.

- [ ] Sieve the old half in March, before [[Seed starting]] needs the table
`,
  },
  {
    id: 'potting-shed-ideas',
    title: 'Ideas',
    folder: 'Potting Shed',
    ago: 25900,
    body: `---
tags: [garden, ideas]
---

- Rainwater from the roof of the shed. 14 square meters, so 10 mm of rain are about 140 liters
- A second thermometer in the hollow, behind the leeks
- Early potatoes in sacks
- Cuttings from the neighbor's black currant, in January, while it sleeps
- Let the program ask me in the evening what I did, instead of hoping that I write it down
- A bench. Every year something is more important than a bench
`,
  },
  {
    id: 'tool-shed',
    title: 'Tool shed',
    folder: 'Potting Shed',
    ago: 52300,
    body: `To repair before March:

- [ ] The handle of the long hoe. Ash, 1.40 m
- [ ] The hose leaks at the tap. It needs the washer for 3/4 inch, and not the one for 1/2 inch that I keep buying
- [x] Sharpen the shears
- [ ] The phone in the greenhouse is empty by noon. New battery, or just leave it on the cable?

Lent out: the big fork, since September, to the neighbor with the black currants. I could trade it for cuttings.
`,
  },
  {
    id: 'reading-list',
    title: 'Reading list',
    folder: 'Reading',
    ago: 13100,
    body: `---
tags: [reading]
---

- [x] The small book about [[Tide tables]] from the harbor museum
- [x] An essay about [[Checklists]], printed, with coffee on page 3
- [x] A booklet about [[Signs on a quay]]
- [ ] Something good about pricing for people who hate selling
- [ ] The manual of the old ticket machine in Hethersay. Forty pages, typed, and clearer than ours
- [ ] The thick one about soil. Third attempt

One rule: write down a single thing that I will do differently, or the book does not count. So far that worked for four out of nine.
`,
  },
  {
    id: 'tide-tables',
    title: 'Tide tables',
    folder: 'Reading',
    ago: 47500,
    body: `---
tags: [reading, time]
---

From the small book in the harbor museum. A tide table is a prediction, everybody treats it as a fact, and it still works. Three reasons:

1. It says for which place it is true. One harbor on every page, never an average.
2. It says what it leaves out. Wind can move the water by half a meter, and that stands on the first page.
3. It is printed once a year, so everybody has the same one.

Our timetable does the first and the third. The second is missing. We print 08:10 as if the sea had agreed. See [[Time zones]].
`,
  },
  {
    id: 'checklists',
    title: 'Checklists',
    folder: 'Reading',
    ago: 40300,
    body: `---
tags: [reading, work]
---

There are two kinds, and they should not be mixed.

- **Read and do.** For what you rarely do. Step by step and in order, such as [[Operator handover]].
- **Do and check.** For what you do every week. You work from memory and then go through the list once, such as [[Release checklist]].

What I changed after reading it: no list has more than nine points, and every point can be answered with yes. A list that nobody finishes is worse than none, because it looks like care.
`,
  },
  {
    id: 'small-data-layers',
    title: 'Small data layers',
    folder: 'Reading',
    ago: 54800,
    body: `---
tags: [reading, code]
---

The argument: write your own data layer as long as it fits on one screen. Ours is \`db.ts\` with 51 lines.

For it:

- We see every query
- Time comes from one place, so a test can move it
- There is nothing to upgrade

Against it:

- Everybody new asks why
- A typo in the name of a column is found by a test, or by a passenger

I still agree. With a second database or a third person the answer will be a different one.
`,
  },
  {
    id: 'signs-on-a-quay',
    title: 'Signs on a quay',
    folder: 'Reading',
    ago: 45900,
    body: `---
tags: [reading, design]
---

Notes from a booklet about signs in harbors, and from standing around.

- People read a sign while they walk. Two seconds, three words
- An arrow without a distance makes people turn back
- What is closed has to be said at the entrance, and not at the end
- Nobody looks up when it rains

The timetable on a phone is a sign too. "has left" does not help somebody who is still in the car. "next boat in 40 min" would.
`,
  },
  {
    id: 'queues',
    title: 'Queues',
    folder: 'Reading',
    ago: 57200,
    body: `---
tags: [reading, gate]
---

Waiting feels longer when you do not know how long it takes, and when others are served first. Ten minutes in one honest line are better than six in the wrong one of two.

At the gate in Wennick there are two lines, and nobody can see which one is for people on foot. One Saturday I took the time: 140 people, 22 minutes, and most of it was looking for the paper.

A faster scanner would not help, see [[Offline scanners]]. "Have your code ready", twenty meters earlier, might. That is a case for [[Signs on a quay]].
`,
  },
  {
    id: 'how-i-keep-notes',
    title: 'How I keep notes',
    folder: '',
    ago: 31700,
    body: `---
tags: [meta]
---

- One note is one thought, with a title that I would search for
- A folder says who may read it. Agents read \`Ferrywell\`, the rest is mine
- Write down why. The code already says what
- A question stays in the note until it is answered, even if that looks untidy
- Every week gets a log, such as [[Week 51]]. It is the only note that may be a mess

When two notes disagree, the newer one is not automatically right. I delete more than I write, and so far I have missed nothing.
`,
  },
  {
    id: 'someday',
    title: 'Someday',
    folder: '',
    ago: 49000,
    body: `Things that are allowed to wait. I read this on the first Sunday of the month.

- Take the night boat to Tolsand myself, once, and write down what is confusing
- Learn to splice a rope
- Give a talk about seats that do not exist
- Write a short history of Ferrywell before I forget the wrong turns

More of the same is in [[Ferrywell/Ideas]] and [[Potting Shed/Ideas]]. If something stays here for two years, it was a wish and not a plan. Then it may go.
`,
  },
  {
    id: 'workbench',
    title: 'Workbench',
    folder: '',
    ago: 2900,
    body: `What I need twice a week and never remember.

\`\`\`sh
# a worktree has no database, so it borrows mine
export FERRYWELL_DB=~/code/ferrywell/data/dev.db

# seats sold on every crossing
sqlite3 $FERRYWELL_DB "select crossing, count(*) from sold_seats group by crossing"

# what the gates saw last
sqlite3 $FERRYWELL_DB "select ticket, gate from scans order by at desc limit 20"
\`\`\`

- The port stays busy when \`pnpm dev\` is stopped the wrong way. \`lsof -i :8080\` finds it
- Fold a test pass before scanning it, everybody does
- The test numbers of the card company are in the password manager, and not here
`,
  },
]

/** An earlier text, written as what stood there instead. */
function was(body: string, ...parts: [now: string, then: string][]) {
  return parts.reduce((text, [now, then]) => text.replace(now, () => then), body)
}

const [holds, refunds] = notes.map(n => n.body)

const holdsByCodex = was(holds,
  [' One number in one place, and no exceptions for single boats.', ''],
  ['| Two people choose B12 | Shows it as free to both | Gives it to the first and tells the second |\n', ''],
  ['- What does the second tab say when the first one has already paid? "This seat is gone" is true and still wrong.\n', ''],
)
const holdsYesterday = was(holdsByCodex,
  ['The server owns the clock', 'How a hold ends'],
  ['The page counts down, and only the server decides when the hold is over.', 'The page counts down and gives the seat back at zero.'],
  ['For every hold the server stores one time, the moment it ends. Whenever somebody asks about a seat, it compares that time with its own clock. If the time has passed, the seat is free, and the answer already says so.\n\n[holds.ts, the end of a hold](paradox://code/src/server/holds.ts?in=remaining)\n\nNothing cleans up in the background. A hold that nobody asks about can lie in the table for a week and does no harm, because the first question about it removes it. A job that runs every minute would be one more thing that can stop without anybody noticing.',
    'The server stores when the hold began. When a page closes too early, a seat stays blocked until somebody at the counter frees it.'],
  ['Why not trust the page?', 'When the page is gone'],
  ['A laptop that slept for an hour still shows nine minutes. A page can be closed, asleep, open twice or an hour behind, and none of that may decide who gets a seat.', 'Hethersay called. The 19:30 left with eleven empty seats, and the map showed all of them as held.'],
  [`| What happens | What the page does | What the server does |
|---|---|---|
| The tab is closed | Nothing, it is gone | Frees the seat when the time is over |
| The laptop sleeps | Shows an old time | Frees the seat when the time is over |
| Somebody pays too late | Sends the payment | Refuses before the card is charged |

The page may still count. People need to see that time is running, and a number that jumps when the laptop wakes up is honest. It only must not act on what it counted. At zero it asks the server which seats are free now.

[Seat holds, all tests](paradox://check/holds)
`, 'Do these people close the tab, or go to the payment form and leave?\n'],
)

/** Texts from before, newest first. The first is the text of today. */
export const versions: Record<string, { at: string; by: string; body: string }[]> = {
  'seat-holds': [
    { at: 'Today, 13:20', by: 'You', body: holds },
    { at: 'Today, 12:52', by: 'Codex, you accepted', body: holdsByCodex },
    { at: 'Yesterday, 21:40', by: 'You', body: holdsYesterday },
    {
      at: '8 Dec, 19:05', by: 'You',
      body: was(holdsYesterday,
        [`> [!decision] Ten minutes, for everybody
> Five were too short, people get up and look for their card. With fifteen, the last seats on a Friday looked sold to everyone who came later.`, 'Five minutes were too short. Try ten.'],
        [' When a page closes too early, a seat stays blocked until somebody at the counter frees it.', ''],
        [`## When the page is gone

Hethersay called. The 19:30 left with eleven empty seats, and the map showed all of them as held.

Do these people close the tab, or go to the payment form and leave?

`, ''],
        ['- [ ] After a month, look at how many holds end without a ticket\n', '']),
    },
  ],
  'refund-rules': [
    { at: 'Today, 13:09', by: 'You', body: refunds },
    {
      at: '13 Dec, 16:22', by: 'You',
      body: was(refunds,
        [`| Until two hours before departure | Everything |
| From then until the boat leaves | Half |`, `| Until a day before departure | Everything |
| Until six hours before | 75 percent |
| Until two hours before | 50 percent |
| From then until the boat leaves | 25 percent |`],
        ['That is the whole reason for the step in the middle.', 'That is the whole reason for the steps in the middle.'],
        [`> [!decision] One step, not a scale
> We had 75, 50 and 25 percent on paper. Nobody at the counter could say the right number without looking it up. "Half" is a sentence that people accept.

`, ''],
        ['Inside the two hours that costs them half', 'Close to departure that costs them most of it']),
    },
  ],
}
