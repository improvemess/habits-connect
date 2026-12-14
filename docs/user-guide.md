# User guide

This guide is for people who use an instance of habits-connect that someone else (the
_operator_) runs. Ask the operator for the address of the instance; below it is written as
`<instance>`, for example `https://habits-connect.example.com`.

## What this is

Friends can share habits with you from the Improvemess Habits app. This server lets an AI
assistant read those shared habits for you: "How is Anna doing with her running
habit this week?" If the friend allows it, it can also
[record entries](#recording-entries): "Check off Anna's running habit for today."

You connect your assistant to the instance once and add the instance as a friend in the Habits
app. Then you share habits to it. Each user sees only what was shared with their own connection.
Invite links are not supported.

## The trust model, plainly

The habits are end-to-end encrypted. The Improvemess Habits sync server (habits-server) only ever
sees ciphertext. This server works like a **friend of the person who shared**: it holds the key
to your shares so that it can decrypt them for you.

- **The operator of the instance can read your habits while a request is processed.**
- **habits-server cannot.**
- Where a friend lets you record entries, the operator could also send such requests in your
  name.
- The provider of your AI assistant receives whatever the assistant reads for you, because it is
  part of the conversation.

If you do not accept that the operator could read your shared habits, run your own instance or use
the single-user [habits-share-server](https://github.com/improvemess/habits-share-server) yourself.

In the app and on the web page the instance is a **connected service**, not a person. That covers
an AI assistant and every other program that uses your password, for example a home automation.
With the write permission it can also send entries for habits that allow it.

## Connect your assistant

The web pages are in English or German, after the language of your browser.

Any assistant that supports remote MCP servers over Streamable HTTP with OAuth works. Use
`<instance>/mcp` as the server URL, then finish on the consent page. The steps for two common
clients follow.

### Claude.ai

1. Open the settings for connectors and add a **custom connector**.
2. As the URL enter `<instance>/mcp`.
3. Start the connection. Your browser opens the consent page of the instance (see below).

### Claude Code

```bash
claude mcp add --transport http habits <instance>/mcp
```

Then run `/mcp` inside Claude Code and sign in to `habits`. A browser window opens with the
consent page.

## The consent page and your password

The consent page names the application that wants access and says in plain words what it may do.
It asks for your **password** (also called connect code).

The password is a long random code that is the only key to what is shared with you. The server does
not know it, and it is not stored. It cannot be reset.

- **First time here:** the new password is shown **once**. Press **Copy** and keep it in your
  password manager, then press **I saved it: allow**.
- **Been here before?** Enter your password and press **Allow**. Several clients can share one
  password and therefore see the same shares: for example, use the same one for the assistant in
  your browser and for the one on your laptop.

If the application also asks to record entries (check off a day, set a value), there is a separate
box for that. It is not ticked: without your tick the application can only do the rest. A
connection you made earlier does not get this permission by itself; connect it again for it.

What this permission does is described under [Recording entries](#recording-entries).

Allowing also signs you in on `<instance>/friend` in the same browser, so you can continue there
with adding your phone.

You will have to enter the password again whenever you connect another client, and after access
expires (refresh tokens last 30 days when unused, and the operator may rotate the server secret,
which also asks everyone to reconnect). Your shares are not affected by that.

### If you lose the password

There is no recovery, by design: nobody, including the operator, can open your list of shares
without it. Create a new password, connect the app again with a new friend link and have the
habits shared again. The old, orphaned list stays unreachable until the operator's retention
period removes it.

## Connect once as a friend

This is the only way to get habits to this server: add it as a **friend** in the Improvemess
Habits app, once. Afterwards you share habits to it like to any other friend. No link per habit,
and no share key ever passes through a chat.

Open `<instance>/friend` in your browser and sign in with your password (right after allowing an
app you are signed in already). The page leads through three steps and notices by itself when your
phone has done its part:

1. **Add to your phone.** The page shows a QR code: scan it with the Habits app (Friends, Add a
   friend, Scan a code) or with the camera of your phone. If you opened the page on the phone
   itself, press **Open in the app**.
2. **Compare the emojis.** The page shows seven emojis with their names, and so does your phone a
   moment later. Press **They match** only if all seven are the same, in the same order. **They
   don't match** declines the request: somebody may be between the two, or the request did not
   come from your phone. **Later** connects without comparing; the friend is then marked **Not
   checked**, with a button to compare at any time. The 60-digit **safety number** of your phone is
   under "Details". With an older app (or habits-server) there are no emojis: the page says so and
   shows the safety number to compare instead; do not accept if your phone shows emojis then.
   Nothing is accepted by itself. Requests wait up to 7 days.
3. **Share a habit** in the app: open a habit, tap Sharing and turn on the new friend
   ("Connected service" unless you named it otherwise). The page shows the habit when it has arrived,
   usually within a minute or two. While the page is not open, the assistant fetches new habits
   with its next tool call and tells you what was added (name and host, never keys). A client that may only
   read does this too.

When you come back, the page shows your friends and the habits they share, with **Add a friend**
for the next one. "Advanced" holds the server (the default is `https://share.habits.improvemess.com`;
a friend on another habits-server needs a separate link for that server), the identities of this
assistant, **Sign out** and **Delete all my data**.

The page stays signed in while you use it, for up to one hour after you entered the password, and
warns you before it signs you out.

**Names.** One password means one friend, however many assistants use it. To tell two
assistants apart, give each its own password and its own name. A new name applies to friend
links you create afterwards; friends you already have keep the old one. To change it for an
existing friend, remove the friend and connect again (the habits have to be shared again).

The friend link contains **no secret**: the habits-server, a single-use code that expires after
24 hours and a public fingerprint. Pasting it into a chat is harmless. It cannot be used to read
anything; a friendship exists only after you accept the request.

**Revocation.** If your friend removes you from a habit, the assistant shows the share with status
`revoked`: remove it from your list with `habits_share_remove`. If your friend rotates the share key, the
status is `stale-key` until a new grant arrives; open the page or any tool (the assistant
fetches new grants itself) or ask your friend to share again. If the sharer removed you as a friend, shares and
friendship end for good; to reconnect create a new friend link.

**Remove a friend** on `<instance>/friend`: the friendship ends on the habits-server and every
share from this friend stops working.

**Lost password.** The key of the identity lives in your encrypted list and is gone with it.
Create a new password, create a new friend link and ask your friends to share again. The old
identity and friendships expire on the habits-server by themselves (after 12 months of not being
used there). Deleting your data yourself, with the password still at hand, cleans them up at once.

## Joint habits

A joint habit is done together: it only counts as done when every member did it. If a friend shares
one with the assistant, you can ask "Did we all do our steps today?". The assistant learns whether
every member did it and how many have not yet, as the friend's phone last sent it. It does not
learn who the other members are.

## Recording entries

The assistant can record a day of a friend's habit: check it off, set a value or add to it. Three
things have to be in place:

1. The friend (the owner of the habit) allows it, for you and for this habit, in their Habits app.
   It is off by default, and their app has to be a version that offers it. The list of the
   assistant shows such habits as writable.
2. You ticked the box for recording entries on the consent page.
3. The habit was shared with the assistant as a friend.

The assistant only **sends a request**. The friend's phone decides and applies it when the app
syncs: when it is opened, and about every 15 minutes. Until then the request is `pending`, and
nothing is recorded yet. Ask the assistant what became of it (tool `habits_share_write_status`):

| Status       | Meaning                                                    |
| ------------ | ---------------------------------------------------------- |
| `pending`    | The friend's phone has not answered yet.                   |
| `applied`    | The entry is recorded.                                     |
| `rejected`   | Not recorded, for example no permission or date too old.   |
| `conflict`   | Not recorded: the friend already has an entry for the day. |
| `superseded` | Not recorded: a newer entry of yours replaced it.          |
| `expired`    | Not recorded: the request was not applied in time.         |
| `undone`     | It was recorded, and the friend took it back.              |

Limits:

- Today and yesterday; up to 7 days back if the friend allows that. Never the future.
- The friend's own entry always wins, and they see and can undo what you recorded.
- Only entries: no notes, habit settings or pauses.
- The servers and the friend's app limit how many requests can be sent.

## Other clients (HTTP API)

Programs that do not speak MCP can use the same functions over HTTP, see
[HTTP API](../README.md#http-api). They sign in like an assistant: you enter your password on the
consent page and choose what they may do.

A program that stays signed in stores tokens on its own machine. Whoever gets them can do what you
allowed until they expire. **Sign out all clients** under "Advanced" on `/friend` ends that for
every assistant and program at once; a single one cannot be signed out.

## Invite links

Invite links are no longer supported, and shares that an earlier version added from one have been
removed. Connect as a friend as described above and have the habit shared again. The share button
for MCP assistants in current app versions still creates an invite link and opens a page that no
longer exists; use the friend link instead.

## Who shared a habit

The assistant and the web page show each habit's name and the friend who shared it ("a friend
without a name" if they chose none). Shares that arrived before this was recorded show no friend; if your friend shares the habit again, it is recorded.

## Remove shares

On the web page `<instance>/friend` use the remove button next to a share, or ask the assistant to
remove a share with the `habits_share_remove` tool (by share id or exact label). Removing a share deletes
its key and reader token from your list on the instance. To revoke the access altogether, ask your
friend to stop sharing in the Habits app.

## What is stored, and for how long

On the instance:

- one encrypted file per user, named by an id derived from the password. It contains your list
  of shares (label, habits-server address, share key, reader token, date added) and, if you
  connected as a friend, the private keys of this server's identity for you and the keys of your
  friends;
- standard access logs of the web server without query strings.

Not stored: your password, the decryption key (it lives only inside the tokens in your
client), the habits themselves, and your conversations.

Retention and deletion:

- The file stays until you remove it or the operator deletes it. Operators can delete files that
  have not been used for a number of days; ask your operator for the period.
- Removing all shares empties the list. To have the whole file deleted, use the deletion
  function your instance offers (it also ends your friendships and removes the identity key on the
  habits-server first, as far as the habits-server answers), or ask the operator and tell them nothing but that you want
  your data deleted: they can only identify the file through your password, so give it to
  them or accept that unused files expire.
- Tokens in your clients expire by themselves (access tokens after 1 hour, refresh tokens after
  30 days) and cannot be revoked individually.

The full description is in the [privacy statement](privacy.md).
