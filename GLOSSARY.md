# Inventory

Stock accounting for a small shop: what the shop holds and who works with it.

## Language

### People and access

**Employee**:
A person who works with the shop's stock and signs in to the API with their own email and password.
_Avoid_: User, worker, staff, account

**Role**:
The kind of work an Employee does, which decides what they may do in the API. Every Employee has exactly one Role: Administrator or Storekeeper.
_Avoid_: Permission level, group

**Administrator**:
An Employee who manages other Employees, for example adds new ones.
_Avoid_: Admin user, superuser, manager

**Storekeeper**:
An Employee who handles the stock itself: manages Products, including their Reorder Levels, and records Stock Movements. An Administrator may only look at Stock Levels and Stock Movements.
_Avoid_: Staff, worker, warehouse worker

**Session**:
The period during which one sign-in of an Employee is valid. It ends when the Employee signs out or when it expires.
_Avoid_: Login, token

### Stock

**Product**:
A kind of goods the shop holds, identified by its SKU. It has a name and a Unit of measure. A Product is never removed, because its Stock Movements refer to it.
_Avoid_: Item, good, article

**SKU**:
The code that identifies one Product. No two Products share a SKU, ignoring letter case. A Product's SKU never changes.
_Avoid_: Article number, code, barcode

**Unit of measure**:
The unit in which a Product's quantities are counted, chosen from a fixed list, for example pieces or kilograms. Quantities have at most three decimal places; quantities in pieces are whole numbers. A Product's Unit of measure never changes, so that past quantities keep their meaning.
_Avoid_: Unit, UOM

**Stock Movement**:
A record that a quantity of one Product entered or left the shop: either a Receipt or a Write-off. It shows when it was recorded, by which Employee, and an optional note. Its quantity is always greater than zero. A Stock Movement never changes and is never removed; a mistake is corrected by a new, opposite Stock Movement.
_Avoid_: Transaction, operation, entry

**Receipt**:
A Stock Movement that brings a quantity of a Product into the shop.
_Avoid_: Income, arrival, goods-in. Not a sales receipt: sales are Write-offs.

**Write-off**:
A Stock Movement that takes a quantity of a Product out of the shop for any reason: sale, damage, loss or own use. A Write-off larger than the Product's Stock Level is not allowed.
_Avoid_: Sale, outflow, issue, disposal

**Stock Level**:
The quantity of a Product the shop holds now: all its Receipts minus all its Write-offs. It is never negative.
_Avoid_: Balance, quantity on hand, remainder

**Reorder Level**:
An optional quantity of a Product, set by a Storekeeper, at which the shop should order more of it. A Product needs reordering when its Stock Level is at or below its Reorder Level. A Product without a Reorder Level never needs reordering, even when its Stock Level is zero.
_Avoid_: Minimum stock, min level, reorder point, threshold
