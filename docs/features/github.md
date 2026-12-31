# Commits in Daily updates

Optional for each person. Someone who connects GitHub gets their own commits as ready-made lines in Daily updates; for everyone else nothing changes.

1. In **User settings → GitHub**, choose **Connect GitHub** and say yes on GitHub's page.
2. Choose which repositories to include, on GitHub. An organisation's repositories need its owner to allow them once.
3. Choose **Sync today's commits** if you had already pushed work that day. Someone who connects with repositories already chosen gets it by itself.
4. Push as usual. In Daily updates, **From GitHub** shows one line per repository for the chosen day. Tap a line to add it to "What I did", and edit it like any other text. Nothing is added or posted by itself.

**Disconnect** in the same place deletes the connection and the commits kept for it. Updates already posted stay.

## What becomes a line

- Commits pushed to any branch of a chosen repository, on the day they were made in India.
- The first line of each message, without prefixes such as `fix(scope):` and pull request numbers. Repeated messages are said once.
- Merges are left out. A day with only messages such as "wip" says "Worked on" and the repository's name.
- When more commits arrive later in the day, picking the new line replaces the older one, unless it was edited.

GitHub sends the app only what is pushed after a repository was chosen. For the day itself, connecting and **Sync today's commits** also bring what the person pushed earlier that day, to any branch. Earlier days are not loaded. A commit is matched by GitHub, through its email: work done under someone else's Git name and email, for example on a shared computer, goes to that person or to nobody.

## Privacy and security

- Nobody else, admins included, can read a person's commits or see whether they connected. Managers read what is posted. The tables have no audit trigger for that reason.
- Kept for 7 days: the first line of the message, the repository's name, the commit's id and its time. No code and no file names, although GitHub's read permission would allow reading them.
- GitHub says whose account it is when someone connects. The access token is used for that and to list the person's own commits of that day, and is not stored.
- Every message from GitHub is checked against its signature. The app is open to any GitHub account, so pushes by people who have not connected are ignored, whatever name is on the commit.

Setting it up is described in [GitHub App for Daily updates](../operations/github-app.md).
