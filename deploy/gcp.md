# Deploying to Google Cloud (Stage 3 extra credit)

The app and its database run on Google Cloud:

| Part                               | Service                                 | Cost-control settings                                                                                                        |
| ---------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Web app (API + built React client) | **Cloud Run**                           | Scales to **zero** when idle, at most **2** instances, 1 vCPU / 512 MB, billed only while handling requests                  |
| PostgreSQL 16                      | **Cloud SQL**                           | Smallest machine (`db-f1-micro`, shared core), **10 GB HDD**, no automatic storage growth, single zone, no automatic backups |
| Passwords / session secret         | **Secret Manager**                      | Free tier                                                                                                                    |
| Container image                    | **Cloud Build** + **Artifact Registry** | Free tier (one small image)                                                                                                  |

**Expected cost:** Cloud Run stays within its free tier for a class project (2 million requests a month).
The database is the only real cost: roughly **$10–20 per month while it's running** (check the current
price on [Cloud SQL pricing](https://cloud.google.com/sql/pricing), `db-f1-micro`). New Google Cloud
accounts get **$300 of free credit**, so this uses only a small part of it. Step 2 sets a budget alert,
and step 13 deletes everything.

**Security:** the database has no open network access (no "authorized networks"); the app reaches it
only through Cloud Run's built-in Cloud SQL connector, authenticated with Google IAM, and only
encrypted connections are allowed. Passwords are random and live in Secret Manager, not in the code.
The app logs in to the database as `trip_app`, which can read and write rows but can't create, alter
or drop tables (see `grantAppUser` in `server/src/init-db.ts`).

> Run the commands **on your own computer** from the repository's root folder, one block at a time.
> Lines starting with `#` are explanations. If you close the terminal, run step 3's variable block
> again before continuing.

---

## 1. Install the Google Cloud CLI and log in

On Arch Linux (from the AUR; other systems: <https://cloud.google.com/sdk/docs/install>):

```bash
yay -S google-cloud-cli
```

```bash
gcloud auth login
```

## 2. Create a project, link billing, and set a budget alert

1. Go to <https://console.cloud.google.com>, sign in with your Google account, and start the **free
   trial** if offered (it asks for a card to verify you; the free trial doesn't charge it).
2. Create the project. The ID must be unique across all of Google Cloud, so add something personal,
   e.g. `trip-planner-yourname`:

```bash
gcloud projects create trip-planner-CHANGE-ME --name="Trip Planner"
```

```bash
gcloud config set project trip-planner-CHANGE-ME
```

3. Link the project to your billing account. List your billing accounts and copy the `ACCOUNT_ID`
   (looks like `0X0X0X-0X0X0X-0X0X0X`):

```bash
gcloud billing accounts list
```

```bash
gcloud billing projects link trip-planner-CHANGE-ME --billing-account=YOUR_ACCOUNT_ID
```

4. **Budget alert**: you get an email at 50%, 90% and 100% of $15. (Alerts don't stop spending by
   themselves; deleting the project in step 13 does.)

```bash
gcloud services enable billingbudgets.googleapis.com
```

```bash
gcloud billing budgets create --billing-account=YOUR_ACCOUNT_ID --display-name="CS 348 trip planner" --budget-amount=15USD --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0
```

## 3. Variables used by the rest of the steps

```bash
export PROJECT=$(gcloud config get-value project)
export REGION=us-central1
export INSTANCE=trip-db
export SA=trip-planner-run@$PROJECT.iam.gserviceaccount.com
export IMAGE=$REGION-docker.pkg.dev/$PROJECT/trip-planner/app
```

## 4. Turn on the services the app uses

```bash
gcloud services enable run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
```

## 5. Create the database (takes about 5–10 minutes)

```bash
gcloud sql instances create $INSTANCE --database-version=POSTGRES_16 --edition=enterprise --tier=db-f1-micro --region=$REGION --storage-type=HDD --storage-size=10 --no-storage-auto-increase --availability-type=zonal --no-backup --ssl-mode=ENCRYPTED_ONLY
```

```bash
gcloud sql databases create tripplanner --instance=$INSTANCE
```

Create random passwords (letters and digits only, so they're safe inside a connection URL) and the
owner account that creates the tables:

```bash
export OWNER_PW=$(openssl rand -hex 24)
export APP_PW=$(openssl rand -hex 24)
export CONN=$(gcloud sql instances describe $INSTANCE --format='value(connectionName)')
```

```bash
gcloud sql users create trip_owner --instance=$INSTANCE --password="$OWNER_PW"
```

(`trip_app`, the app's restricted account, is created by the init job in step 9, with SQL, because
accounts created through gcloud automatically get admin rights on Cloud SQL.)

## 6. Store the secrets in Secret Manager

```bash
printf '%s' "postgresql://trip_owner:$OWNER_PW@/tripplanner?host=/cloudsql/$CONN" | gcloud secrets create owner-database-url --data-file=-
printf '%s' "postgresql://trip_app:$APP_PW@/tripplanner?host=/cloudsql/$CONN" | gcloud secrets create app-database-url --data-file=-
printf '%s' "$APP_PW" | gcloud secrets create app-db-password --data-file=-
printf '%s' "$(openssl rand -hex 32)" | gcloud secrets create session-secret --data-file=-
```

The passwords now live only in Secret Manager, so clear them from the terminal:

```bash
unset OWNER_PW APP_PW
```

## 7. A service account for the app (least privilege)

The app runs as its own Google identity that may only connect to Cloud SQL and read secrets:

```bash
gcloud iam service-accounts create trip-planner-run --display-name="Trip Planner (Cloud Run)"
```

```bash
gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$SA --role=roles/cloudsql.client
gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$SA --role=roles/secretmanager.secretAccessor
```

## 8. Build the container image (in the cloud; no Docker needed on your computer)

```bash
gcloud artifacts repositories create trip-planner --repository-format=docker --location=$REGION
```

```bash
gcloud builds submit --tag $IMAGE:v1 .
```

This uploads the code (minus what `.gcloudignore` excludes), builds the `Dockerfile` and stores the
image. It takes a few minutes.

## 9. Create the tables and sample data (one time)

A one-off **Cloud Run job** runs `server/dist/init-db.js` with the owner account: it creates the
tables and indexes, loads the sample data (alice/bob/carol/dave, password `password123`) and creates
the restricted `trip_app` account. `ALLOW_DB_RESET=yes` is required because it drops all tables.

```bash
gcloud run jobs create db-init --image=$IMAGE:v1 --region=$REGION --service-account=$SA --set-cloudsql-instances=$CONN --command=node --args=server/dist/init-db.js --set-env-vars=ALLOW_DB_RESET=yes,APP_DB_USER=trip_app --set-secrets=DATABASE_URL=owner-database-url:latest,APP_DB_PASSWORD=app-db-password:latest --max-retries=0 --task-timeout=300
```

```bash
gcloud run jobs execute db-init --region=$REGION --wait
```

Then delete the job, so it can never be run again by accident (it would erase the live data):

```bash
gcloud run jobs delete db-init --region=$REGION --quiet
```

## 10. Deploy the app

```bash
gcloud run deploy trip-planner --image=$IMAGE:v1 --region=$REGION --service-account=$SA --add-cloudsql-instances=$CONN --set-secrets=DATABASE_URL=app-database-url:latest,SESSION_SECRET=session-secret:latest --set-env-vars=PG_POOL_MAX=5 --allow-unauthenticated --min-instances=0 --max-instances=2 --cpu=1 --memory=512Mi --concurrency=80
```

It prints the **Service URL** (`https://trip-planner-….run.app`): that's the URL to submit. Open
it, log in as `alice` / `password123`, add and edit a trip, run a report.

Note: with `--min-instances=0`, the first visit after a quiet period takes a few seconds while an
instance starts ("cold start"). That's the trade-off for paying nothing while idle.

## 11. Deploying a new version later

```bash
gcloud builds submit --tag $IMAGE:v2 .
```

```bash
gcloud run deploy trip-planner --image=$IMAGE:v2 --region=$REGION
```

(The other settings are kept.) Delete images you no longer need, to keep storage in the free tier:

```bash
gcloud artifacts docker images delete $IMAGE:v1 --delete-tags --quiet
```

## 12. Saving money before the grading window

The database is billed while it runs. If you deploy early to test, you can stop it until shortly
before **12/11** (the app shows errors while it's stopped; storage is still billed, a few cents):

```bash
gcloud sql instances patch $INSTANCE --activation-policy=NEVER
```

Start it again (it must be running from **12/11 to 12/23** for the TA):

```bash
gcloud sql instances patch $INSTANCE --activation-policy=ALWAYS
```

## 13. Delete everything after 12/23

The course asks you to remove your instances and data after grading. Deleting the project removes
the app, database, secrets and images, and stops all billing:

```bash
gcloud projects delete $PROJECT
```

## Automatic budget cutoff (recommended for paid accounts)

Budget alerts only send emails. This adds a **kill switch**: a second budget, just for this project,
publishes its cost updates to Pub/Sub, and a small function (`deploy/stop-billing/`) **turns off
billing for the project** once the month's cost passes the budget, which stops every paid service.

Know before arming it:

- It isn't instant: Google sends cost updates a few times a day, with a delay of hours. With Cloud
  Run capped at 2 instances, the possible overshoot is small.
- When it fires, the whole site goes down, and Google warns that some resources may be deleted
  when billing is turned off. The $40 threshold is far above normal use (mostly the database), so
  only a real problem should reach it. Set it a bit higher (`--budget-amount`) if you prefer.
- The function itself costs nothing in practice (a few runs a day).

Variables (`YOUR_ACCOUNT_ID` from `gcloud billing accounts list`):

```bash
export BILLING_ACCOUNT=YOUR_ACCOUNT_ID
export KILL_SA=billing-killswitch@$PROJECT.iam.gserviceaccount.com
```

Turn on the services it uses and create the Pub/Sub topic:

```bash
gcloud services enable cloudbilling.googleapis.com pubsub.googleapis.com cloudfunctions.googleapis.com eventarc.googleapis.com
```

```bash
gcloud pubsub topics create billing-alerts
```

Its own service account, allowed only to unlink this project from billing and to receive the
Pub/Sub events:

```bash
gcloud iam service-accounts create billing-killswitch --display-name="Budget kill switch"
```

```bash
gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$KILL_SA --role=roles/billing.projectManager
gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$KILL_SA --role=roles/run.invoker
```

The project's budget, which publishes to the topic:

```bash
gcloud billing budgets create --billing-account=$BILLING_ACCOUNT --display-name="Trip Planner kill switch" --budget-amount=40USD --filter-projects=projects/$PROJECT --notifications-rule-pubsub-topic=projects/$PROJECT/topics/billing-alerts
```

Deploy the function in **dry-run mode** first (it only logs what it would do):

```bash
gcloud functions deploy stop-billing --gen2 --runtime=nodejs22 --region=$REGION --source=deploy/stop-billing --entry-point=stopBilling --trigger-topic=billing-alerts --service-account=$KILL_SA --trigger-service-account=$KILL_SA --set-env-vars=PROJECT_ID=$PROJECT,DRY_RUN=true --max-instances=1
```

**Test it** with a fake "over budget" message, then read the function's logs. After a minute you
should see `DRY RUN: over budget, billing WOULD be disabled now`:

```bash
gcloud pubsub topics publish billing-alerts --message='{"budgetDisplayName":"test","costAmount":100,"budgetAmount":40,"currencyCode":"USD"}'
```

```bash
gcloud functions logs read stop-billing --region=$REGION --limit=10
```

**Arm it** by deploying again with `DRY_RUN=false`. (Don't publish the test message after this:
it would really turn billing off.)

```bash
gcloud functions deploy stop-billing --gen2 --runtime=nodejs22 --region=$REGION --source=deploy/stop-billing --entry-point=stopBilling --trigger-topic=billing-alerts --service-account=$KILL_SA --trigger-service-account=$KILL_SA --set-env-vars=PROJECT_ID=$PROJECT,DRY_RUN=false --max-instances=1
```

**If it ever fires:** find out what used the money first (Cloud Console → Billing → Reports), fix it,
then link billing again and start the database:

```bash
gcloud billing projects link $PROJECT --billing-account=$BILLING_ACCOUNT
```

```bash
gcloud sql instances patch $INSTANCE --activation-policy=ALWAYS
```

## For the demo video

Show that it's really in the cloud: the Service URL in the browser, then in the
[Cloud Console](https://console.cloud.google.com): **Cloud Run → trip-planner** (the service and its
logs) and **SQL → trip-db** (the PostgreSQL instance). Adding a trip in the live app and seeing it in
the report shows the TA's test working end to end.

## Troubleshooting

- **`gcloud builds submit` fails with a permission error** about the build service account: newer
  projects build with the Compute Engine default service account. Grant it the builder role, then retry:
  `gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$(gcloud projects describe $PROJECT --format='value(projectNumber)')-compute@developer.gserviceaccount.com --role=roles/cloudbuild.builds.builder`
- **The app says "Internal server error" on every page**: check the logs
  (`gcloud run services logs read trip-planner --region=$REGION --limit=50`). Usually the database is
  stopped (step 12) or step 9 wasn't run.
- **`--allow-unauthenticated` is refused**: some school/organization accounts forbid public services.
  Use a personal Google account for this project.
