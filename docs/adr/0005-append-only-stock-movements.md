# Stock Movements are append-only and dated by the server

A Stock Movement (Receipt or Write-off) is never edited or deleted once recorded, and its time is always the server's time of recording. A mistake is corrected by recording a new, opposite Stock Movement, with a note that explains it. We chose this so that the movement history of a Product is a trustworthy record of who did what, and so that the rule "a Stock Level is never negative" only has to be checked at one point: when a new Write-off is recorded.

## Rules

- The API has no endpoint that changes or deletes a Stock Movement.
- A client cannot set the time of a Stock Movement. There is no backdating.
- Every Stock Movement stores the Employee who recorded it and an optional free-text note.

## Consequences

- Correcting a mistake leaves two extra rows in the history. This is intended: the history shows the mistake and its fix.
- A Receipt recorded late (for example the next day) carries the time it was recorded, not the time the goods arrived. The note can say when they arrived.
- Because history never changes and is never backdated, the Stock Level can never have been negative at any past moment, so checking only the current Stock Level on each Write-off is enough.

## Considered options

- Editable or deletable Stock Movements: rejected, an edit to an old Receipt could make the Stock Level negative at a later moment and would erase who recorded what.
- Client-supplied movement dates: rejected, a backdated Write-off could make a past Stock Level negative, and checking that needs a scan of the whole history.
