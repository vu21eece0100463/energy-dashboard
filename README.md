# Iotiq Energy Dashboard

Browser dashboard for energy meters whose readings are stored in DynamoDB (`energymeter_readings`) by an AWS IoT Core rule.

## Setup (VS Code terminal)
1. Install Node.js 18 or newer.
2. `npm install`
3. Copy `.env.example` to `.env` and set `JWT_SECRET` and `AWS_REGION`.
4. Give the app AWS access: run `aws configure` with an IAM user that has dynamodb:Query on the table.
5. Create users and assign meters:
   - `node manage.js add-user admin Admin@123 admin`
   - `node manage.js add-user user_1 User1@123`
   - `node manage.js add-device user_1 EM_001`
6. `npm start`, then open http://localhost:3000

## Add a new meter or user later
- New meter: create it in IoT Core, then `node manage.js add-device user_1 EM_002`
- New user: `node manage.js add-user user_2 Pass@123`, then add devices to it.
- Change the passwords above before real use.
