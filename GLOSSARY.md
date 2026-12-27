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
An Employee who handles the stock itself.
_Avoid_: Staff, worker, warehouse worker

**Session**:
The period during which one sign-in of an Employee is valid. It ends when the Employee signs out or when it expires.
_Avoid_: Login, token
