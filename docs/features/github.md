# Commits in Daily updates

Optional for each person. Someone who connects GitHub finds their own commits filled in when they start a daily update, as a short summary if they want one. For everyone else nothing changes.

1. In **User settings → GitHub**, choose **Connect GitHub** and say yes on GitHub's page.
2. Choose which repositories to include, on GitHub. **All repositories** covers every one, also those made later; with **Only select repositories** the others stay out. What you already pushed that day is loaded when you come back. An organisation's repositories need its owner to allow them once; what is pushed after that is included.
3. Push as usual. A new update starts with one line per repository in "What I did". Change or delete it like any other text. Nothing is posted by itself.
4. What you push after posting, or while you are typing, is offered under **From GitHub**. Tap a line to add it.

**Disconnect** in the same place deletes the connection, and the commits and summaries kept for it. Updates already posted stay.

## What becomes a line

- Commits pushed to any branch of a chosen repository, on the day they were made in India.
- The first line of each message, without pull request numbers. Repeated messages are said once.
- Messages are grouped by the area they name: `fix(certificates): show the category` becomes "certificates (show the category)". Short names are written out, such as "sign-in" for `auth`. Messages that name no area follow after the groups. No AI is used for this.
- Every commit of the day is in the line, whichever branch it is on. Only when an update would run out of room (4,000 characters) are the rest counted ("and 4 more"): past about 1,500 characters for one repository, and 3,200 for all of them together.
- Merges are left out. A day with only messages such as "wip" says "Worked on" and the repository's name.
- When more commits arrive later in the day, the new line takes the place of the older one, unless it was edited. A line that was deleted is not put back while the page is open.

GitHub sends the app only what is pushed after a repository was chosen. For the day itself, connecting and choosing repositories also bring what the person pushed earlier that day, to any branch. If some of it could not be loaded, User settings says so and offers **Try again**. Earlier days are not loaded. Every repository pushed to that day is looked through, and every branch.

## Whose commit it is

GitHub finds the person through the commit's email. Work done under someone else's Git name and email, for example on a shared computer, goes to that person.

Some commits have an email that names nobody: one that is on no GitHub account, or `noreply@users.noreply.github.com`. They go to the connected person who brings them to GitHub first. Merging them on GitHub's website does not count. When connecting or syncing, GitHub does not say who was first, so they are included only if nobody else pushed to that repository that day.

## Summaries

With summaries on, each line is one sentence about the day's work in that repository, written from all of that day's commit messages by Google's Gemini through Vercel's AI Gateway.

- **Yes or no:** someone who connects starts with summaries on, and the page says so before they connect. People who connected before summaries existed are asked once in Daily updates, and nothing is sent until they say yes. Both can change it in **User settings → GitHub**; turning summaries off deletes the ones kept.
- **When:** opening Daily updates has the missing ones written for today and yesterday, for every repository. More commits that day mean a new summary.
- **Without an answer** from the AI service, the line with the commit messages by area stays.
- A summary never changes a posted update, a line the person edited, or a text they are typing. After posting and while typing, it is offered under **From GitHub**.
- **What is sent:** the first line of every commit message of the day, for each repository. The person's name, the repository's name and the code are not sent, but a commit message can mention them. Every request asks for a provider that does not train on it.

## Privacy and security

- Nobody else, admins included, can read a person's commits or summaries, or see whether they connected. Managers read what is posted. The tables have no audit trigger for that reason.
- Kept for 7 days: the first line of the message, the repository's name, the commit's id and its time, and the summaries with their earlier versions. No code and no file names, although GitHub's read permission would allow reading them.
- GitHub says whose account it is when someone connects. The access token is used for that and to list the person's own commits of that day, and is not stored.
- Every message from GitHub is checked against its signature. The app is open to any GitHub account, so pushes by people who have not connected are ignored, whatever name is on the commit.

Setting it up is described in [GitHub App for Daily updates](../operations/github-app.md).
