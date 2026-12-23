# Setlist to Apple Music

A Claude Code skill that turns a concert setlist into an AppleScript that builds an Apple Music playlist. Songs already in your library get added automatically. For songs that are on Apple Music but not in your library yet, it opens each one's exact page in Music so adding it is one right-click.

## Setup

Drop this file into your project's `skills/` folder (or `~/.claude/skills/` for global use) and Claude Code will pick it up as a `/setlist-to-apple-music` slash command.

## Usage

```
/setlist-to-apple-music
```

Then paste your setlist (a setlist.fm copy-paste works well). Claude will parse it, generate the AppleScript, and ask before running it.

---

## SKILL

**Name:** setlist-to-apple-music  
**Description:** Takes a setlist and builds an Apple Music playlist using AppleScript: library songs are added automatically, and Apple Music catalog songs are opened one by one for a quick add. I'm sure there's an easier way, but here's how I roll.

### Why it works this way

AppleScript can only see tracks already in your library. It can't search the Apple Music catalog or add catalog songs to a playlist, even with a subscription. So the script works in two passes:

1. **Library pass:** finds each song in your library (matching on artist) and adds it to the playlist with no clicks.
2. **Catalog pass:** for each song that isn't in your library, looks it up with Apple's free iTunes Search API (no login, no developer account) and opens that song's page in Music. You right-click it → Add to Playlist.

### Instructions

When the user invokes this skill:

1. Ask the user to paste their setlist if they haven't. Accept numbered lists, plain lists, or setlist.fm copy-paste (which often has markdown links and "Play Video" lines).

2. Parse it into song titles only. Strip leading numbers, "Play Video" lines, URLs (use link text only), section markers like "Encore:", and other notes. Keep cover annotations out of the title but remember them (see Notes).

3. Identify the **artist**, plus venue, city and year if available. A setlist.fm URL gives all of these (e.g. `/setlist/dragonforce/2026/the-fillmore-charlotte-nc-...` → DragonForce, The Fillmore, Charlotte NC, 2026). Ask if the artist is unclear. Ask which country's Apple Music storefront the user is on (e.g. `us`, `ca`, `gb`) if you don't know it.

4. Fill in the template below: the header comment, `artistName`, `searchName`, `storeCountry`, `songNames`, and the default playlist name (`<Artist> – <City> <Year>`). Escape any `"` in titles as `\"`. Keep the rest of the template as-is.

   ```applescript
   -- <Artist> @ <Venue>, <City> (<Year>)
   -- Pass 1: finds each song in your library and adds it to the playlist automatically.
   -- Pass 2: for catalog-only songs (on Apple Music but not yet in your library), looks each
   --         one up with the free iTunes Search API and opens its exact page in Music,
   --         so you just right-click → Add to Playlist.

   set artistName to "<Artist>" -- matched (contains) against library artist tags
   set searchName to "<Artist>" -- used in the catalog lookup
   set storeCountry to "<cc>" -- Apple Music storefront, e.g. "ca", "us"
   set songNames to {"Song One", "Song Two", "Song Three"}

   set playlistName to text returned of (display dialog "Playlist name:" default answer "<Artist> – <City> <Year>")

   tell application "Music"
   	activate
   	if not (exists user playlist playlistName) then
   		make new user playlist with properties {name:playlistName}
   	end if
   	set targetPlaylist to user playlist playlistName
   end tell

   -- Pass 1: library
   set notFound to {}
   set addedCount to 0
   repeat with songRef in songNames
   	set songName to songRef as text
   	set matchedTrack to missing value
   	tell application "Music"
   		set hits to {}
   		try
   			set hits to search library playlist 1 for songName only songs
   			if hits is missing value then set hits to {}
   		end try
   		repeat with t in hits
   			if (artist of t) contains artistName then
   				if (name of t) is songName then
   					set matchedTrack to contents of t
   					exit repeat
   				else if matchedTrack is missing value then
   					set matchedTrack to contents of t
   				end if
   			end if
   		end repeat
   		if matchedTrack is not missing value then
   			duplicate matchedTrack to targetPlaylist
   			set addedCount to addedCount + 1
   		end if
   	end tell
   	if matchedTrack is missing value then set end of notFound to songName
   end repeat

   -- Pass 2: catalog-only songs. AppleScript can't search the Apple Music catalog or add
   -- catalog songs to a playlist, so look up each song's exact link and open it in Music.
   -- (No keystrokes, focus checks or clipboard juggling: all of those failed in testing.)
   set totalMissing to count of notFound
   repeat with i from 1 to totalMissing
   	set songName to item i of notFound
   	set songURL to my pickMatch(my catalogLookup(searchName & " " & songName, storeCountry), artistName, songName)
   	if songURL is not missing value then
   		-- Hand the link to macOS, NOT to Music: Music's own "open location" treats it as an
   		-- audio stream and queues a dead item named after the track ID instead of showing it.
   		open location songURL
   		set msg to "Opened in Apple Music. Right-click the highlighted song → Add to Playlist → " & playlistName
   	else
   		set the clipboard to searchName & " " & songName
   		set msg to "Couldn't find it in the catalog automatically. In Music press ⌘F, ⌘V, Return (the search is on your clipboard)."
   	end if
   	display dialog "(" & i & "/" & totalMissing & ") From Apple Music: \"" & songName & "\"" & return & return & msg buttons {"Skip", "Added ✓"} default button "Added ✓"
   end repeat

   display dialog "Done! " & addedCount & " added from your library, " & totalMissing & " opened from Apple Music." buttons {"OK"} default button "OK"

   -- Returns rows of "artist<TAB>title<TAB>url" from the iTunes Search API.
   on catalogLookup(q, storeCountry)
   	set sh to "f=$(mktemp); curl -sG --max-time 10 https://itunes.apple.com/search --data-urlencode " & quoted form of ("term=" & q) & " -d entity=song -d limit=10 -d country=" & storeCountry & " -o \"$f\"; for i in 0 1 2 3 4 5 6 7 8 9; do a=$(plutil -extract results.$i.artistName raw -o - \"$f\" 2>/dev/null) || break; t=$(plutil -extract results.$i.trackName raw -o - \"$f\" 2>/dev/null); u=$(plutil -extract results.$i.trackViewUrl raw -o - \"$f\" 2>/dev/null); printf '%s\\t%s\\t%s\\n' \"$a\" \"$t\" \"$u\"; done; rm -f \"$f\""
   	try
   		return paragraphs of (do shell script sh)
   	on error
   		return {}
   	end try
   end catalogLookup

   -- Prefers an exact title by the artist; otherwise the first result by the artist.
   on pickMatch(rows, artistName, songName)
   	set bestURL to missing value
   	set savedTID to AppleScript's text item delimiters
   	set AppleScript's text item delimiters to tab
   	repeat with r in rows
   		set parts to text items of (r as text)
   		if (count of parts) ≥ 3 then
   			set a to item 1 of parts
   			set t to item 2 of parts
   			set u to item 3 of parts
   			if a contains artistName and u starts with "http" then
   				if t is songName then
   					set bestURL to u
   					exit repeat
   				else if bestURL is missing value then
   					set bestURL to u
   				end if
   			end if
   		end if
   	end repeat
   	set AppleScript's text item delimiters to savedTID
   	return bestURL
   end pickMatch
   ```

5. Write the script to `<artist>_setlist.applescript` in the working directory (lowercase, underscores), show it to the user, and ask: "Run this now, or open it in Script Editor yourself?"

6. If they say run, use the Bash tool: `osascript <artist>_setlist.applescript`. Tell them a playlist-name dialog will appear, then one dialog per catalog song. On first run macOS will ask to let the terminal (or Script Editor) control Music — they need to allow it.

7. Otherwise, tell them: open **Script Editor**, paste the contents, and hit **Run**. Library songs are added automatically; for each Apple Music song not in their library, it opens that song's page in Music — right-click → Add to Playlist.

### Notes

- `artistName` is matched with `contains` against the track's artist, so use the shortest unambiguous form (e.g. "DragonForce", not "DragonForce feat. ..."). For a solo artist with a common name, still use their name as it appears in Music.
- `searchName` is the artist's current full name, used for catalog searches. Usually it equals `artistName`. They differ when a band renamed itself and older albums may be tagged under the old name: e.g. Rhapsody of Fire (formerly Rhapsody) → `artistName` "Rhapsody" (matches both), `searchName` "Rhapsody of Fire". Watch for this whenever older songs in the setlist predate a name change.
- Titles with apostrophes: write them with a straight `'` in the script. If the library tags use a curly `’`, the exact-title check can miss, so pass 1 may fall back to another track by the artist — mention it when a title has an apostrophe.
- Covers: if the setlist marks a song as a cover (e.g. "(Iron Maiden cover)"), the band's own recording may not exist — mention this to the user, since pass 1 will only match the performing artist.
- Pass 1 takes the first matching artist track if there's no exact title match, which may be a live or re-recorded version. Mention this if the artist has many versions of a song.
- "Not in your library" songs are usually on Apple Music, not missing. AppleScript can only see library tracks; it cannot search the catalog or add catalog tracks to a playlist. Full automation would need the Apple Music API, which requires a paid Apple Developer membership — don't propose it unless the user asks.
- Pass 2 history — do NOT reintroduce: `music.apple.com/search?term=` links (Music drops the term); UI-scripted ⌘F/typing (stray Space/Return starts playback, first song lost during page switch); `AXFocusedUIElement` (hung for minutes); saving/restoring the clipboard (read a 30 MB image and stalled). The current lookup needs only network access, `curl` and `plutil` (macOS 12+).
- Open song links with plain `open location` (Standard Additions), never inside `tell application "Music"`: Music's `open location` is for audio streams and just queues a broken item named after the track ID.
- `pickMatch` requires the result's artist to contain `artistName`, so renamed bands still match (e.g. "Rhapsody" matches "Rhapsody of Fire").
- This only works on macOS (12+) with the Music app.
