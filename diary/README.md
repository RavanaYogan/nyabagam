# diary

Your entries live here, one Markdown file per entry, named by the entry's id.

These files are the diary. Everything else in this project is derived from
them: the database under `.data/` is an index that can be deleted and rebuilt
at any time, and nothing in the app will ever ask you to delete anything in
*this* folder.

They are plain text on purpose. You can read them in any editor, edit one by
hand, grep them, and still open them in twenty years. Run **Rebuild index** in
Settings after editing by hand.

Commit this folder. Git is the backup and the sync — push to a private remote
and `git pull` brings the diary to another machine. Two machines editing
different entries merge on their own.
