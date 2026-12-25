# Bookstore service: update first, then its address

Nothing here has been run on the live machines. It waits for Robin's yes.

## What changes for readers
- Today the public address doesn't reach the bookstore at all, and the service behind it is an older version that would still offer the four paid excerpts.
- After both steps the address works, and the four excerpts are no longer offered. The free Haydock excerpt also stops, until a complete reviewed text replaces it.
- Nothing is for sale until a complete book is signed. The first is Confessions.
- Purchases, customers, keys, settings and book files are not touched.

## Step 1, the service (container 136, about 10 seconds of interruption)
From Robin's computer, in this folder:
```
scp bookstore-service.tgz update.sh root@192.168.0.187:/root/
ssh root@192.168.0.187 'pct push 136 /root/bookstore-service.tgz /root/bookstore-service.tgz && pct push 136 /root/update.sh /root/update.sh && pct exec 136 -- bash /root/update.sh /root/bookstore-service.tgz'
```
It checks the file, backs up the database, keeps the old program beside the new one, and goes back by itself if the new version doesn't answer. To go back later: `pct exec 136 -- bash /root/update.sh --back`.

## Step 2, the address (container 115, all sites on the router pause for a few seconds)
```
scp router.sh root@192.168.0.187:/root/
ssh root@192.168.0.187 'pct push 115 /root/router.sh /root/router.sh && pct exec 115 -- bash /root/router.sh'
```
It refuses to run before step 1. It adds rules for hg5iggi7gw6k.sanctissimissa.com and bookstore.robin.mba, checks both, checks that the other sites answer as before, and removes the rules again if not. The certificates for both names are already there, valid to March 2027.

## Checked
- Step 1 was rehearsed on a copy with the live database layout, the live catalogue and the live books: update, way back, wrong file, and a broken new version that returned to the old one by itself.
- Step 2's rule comes from an existing rule's layout. The script has NOT been tried, because there is no second router to try it on.

Built from master ca10ce7. Package SHA-256: e7e8064112d0e2f63829ed37a6a560d6df3f2deb5bd19079f22192e0a3034b94
