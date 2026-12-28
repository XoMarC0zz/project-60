#!/bin/zsh
# Double-click to run Project 60 on this Mac for a look or a test.
cd "$(dirname "$0")"
(sleep 1; open "http://localhost:5160") &
python3 -m http.server 5160
