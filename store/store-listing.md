# Store listing: TopOne Admin (staff app)

Text and answers for the staff app (`com.topone.admin`). The customer app's
listing is in the TopOne-App-Guest repo, under `store/store-listing.md`.

Character limits are shown in brackets after each field. Every field below fits
its limit.

## How to release it (decision to make)

Only TopOne staff can use this app. It needs a staff email, password and access
code. It doesn't have to be public:

| Store | Recommended | Why |
| --- | --- | --- |
| App Store | **Unlisted app distribution** | It goes through normal review, but it doesn't show up in search. Staff install it from a private link. Apple may reject a public app that only employees can use. |
| Google Play | **Internal testing track**, or a public listing | Internal testing lets up to 100 people install it by invitation, with no full review. A public listing also works, because nobody can get past sign-in without a staff code. |

The text below is needed either way. Apple still reviews unlisted apps, and
Google asks for a listing even for internal testing.

---

## Google Play

**App name** (30)

```text
TopOne Admin
```

**Short description** (80)

```text
Staff app for TopOne salons: messages, services, offers and opening hours.
```

**Full description** (4,000)

```text
TopOne Admin is the staff app for TopOne Hair & Beauty. It is only for TopOne team members: you need a staff account and access code from the salon to sign in.

With TopOne Admin, staff can:
• Reply to customer messages and booking requests
• Update the service menu, prices and durations for each salon
• Post offers and news to the What's on section of the customer app
• Add looks to the Collection gallery
• Manage each salon's address, contact details, photos and opening hours

Looking to book an appointment? Download the TopOne Hair & Beauty app instead.
```

**Category:** Business

**Graphics:** a 512 × 512 icon (scaled from `assets/icon.png`), a 1024 × 500
feature graphic, and 2 or more phone screenshots. The screenshots should be
taken with the review account.

### App content forms

| Form | Answer |
| --- | --- |
| Privacy policy | https://topone.co.uk/privacy/ (see the to-do list below) |
| Ads | No |
| App access | All features need a sign-in. Give the review staff account (see below) |
| Content rating | Same as the customer app: No to all content questions, Yes to "users interact" (staff message customers). Expected PEGI 3 / Everyone |
| Target audience | 18 and over |
| News, COVID-19, government, financial, health | No / None |
| Account deletion | Not required. Staff can't create accounts in the app; the salon creates them |
| Advertising ID | No |

### Data safety (staff app)

**Does your app collect or share any of the required user data types?** Yes.
Nothing is shared, and nothing is used for ads or tracking.

| Data type | Collected | Required? | Purpose |
| --- | --- | --- | --- |
| Personal info: Email address | Yes | Required | App functionality, Account management |
| Personal info: Name | Yes | Required | App functionality |
| Personal info: User IDs | Yes | Required | App functionality, Account management |
| Messages: Other in-app messages | Yes | Required | App functionality (staff replies to customers) |
| Photos and videos: Photos | Yes | Optional | App functionality (pictures staff upload for offers, the Collection and salon pages) |

- **Encrypted in transit?** Yes (HTTPS to Supabase).
- **Can users request deletion?** Staff accounts are removed by the salon on
  request. Give enquiriesrichmond@top1one.co.uk as the contact.

---

## App Store

**Name** (30)

```text
TopOne Admin
```

**Subtitle** (30)

```text
For TopOne salon staff
```

**Description** (4,000): use the same text as Google Play above.

**Keywords** (100)

```text
salon,staff,admin,bookings,messages,services,opening hours,topone
```

**Category:** Business

**URLs:** Support `https://topone.co.uk/contact-us/`, Privacy policy
`https://topone.co.uk/privacy/`.

**Screenshots:** iPhone 6.9-inch (1320 × 2868) and iPad 13-inch
(2064 × 2752). The app supports iPad (`ios.supportsTablet: true`), so Apple
wants both.

**On iPad the app turns sideways.** `"orientation": "portrait"` only applies
to iPhone. For iPad, Expo adds all four orientations, because App Store
Connect rejects iPad apps without them. iPadOS also lets people resize the
app's window. Check every screen on an iPad simulator, upright and sideways.
The gallery photo grid on the Collections tab now resizes when the iPad turns.

**Age rating:** None / No to everything, Yes to messaging.

**App Privacy** (all linked to the user, none used for tracking, purpose: App
Functionality):

| Category | Type |
| --- | --- |
| Contact Info | Name, Email Address |
| User Content | Photos or Videos; Customer Support (messages) |
| Identifiers | User ID |

**Export compliance:** standard HTTPS only, so it's exempt. `app.json` already
says so (`ITSAppUsesNonExemptEncryption: false`).

---

## App review details (both stores)

**Review account:** a dedicated staff login (email, password and access code)
made only for reviewers. Put all three in the review forms.

**Watch out:** a staff login can see real customers' names, phone numbers and
messages. Before submitting, decide how to keep reviewers away from real
customer data. One option is a demo salon with made-up customers that the
review account is limited to.

**Notes for the reviewer:**

```text
TopOne Admin is the internal staff app for TopOne Hair & Beauty, a hair and beauty salon in London. It is not for the public: staff sign in with an email, password and an access code issued by the salon. The test login above includes all three.

Staff use it to reply to customer messages, edit the service menu, post offers, add gallery images and manage salon opening hours. Customers use the separate TopOne Hair & Beauty app.
```

---

## To do before submitting

- [ ] Choose how to release it (unlisted / internal testing / public).
- [ ] Create the review staff account and decide how to keep it away from real customer data.
- [ ] Add a short "Staff app" section to https://topone.co.uk/privacy/. Right now the page only covers the customer app.
- [x] Add the Supabase variables to the staff app's production build settings on expo.dev.
- [ ] Check every screen on an iPad, upright and sideways.
- [ ] Make the feature graphic and take the screenshots.
