# JomSchool_New

## Parent registration by email

Parents confirm their email address with a six-digit code before activating their JK-Campus wallet. The mobile number stays on the parent profile as contact information. Parents choose a separate six-digit wallet PIN during activation.

The verification service uses AWS Lambda, API Gateway, DynamoDB and Amazon Simple Email Service (SES). A code is valid for five minutes, for one use, and for up to five attempts. A new code replaces the previous one. Requests are limited to one per minute and five per UTC day per email address, and 30 per hour per IP address.

### Enable delivery with GitHub Actions

1. In [Amazon SES](https://docs.aws.amazon.com/ses/latest/dg/creating-identities.html), verify the sender email address or its domain in the AWS region you will deploy to. While the region is in the [SES sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html), verify test recipients too. Request production access before accepting registrations from arbitrary email addresses.
2. Configure an [AWS role for GitHub Actions OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws). Restrict its trust to this repository’s main branch. Give it permission to deploy the SAM stack, including its function role and deployment artifacts.
3. In GitHub **Settings → Secrets and variables → Actions → Variables**, add `AWS_ROLE_ARN`, `AWS_REGION` and `SES_FROM_EMAIL`. Use the verified sender address alone, without a display name.
4. On **main**, run **Actions → Deploy email OTP → Run workflow**. The workflow deploys the `jk-campus-email` stack, writes its public `VerificationApiUrl` to `assets/campus-email.js`, bumps the service worker cache version and pushes that change to main. The workflow needs permission to push to main. Keep AWS credentials out of the website.
5. Once Vercel deploys the updated site, open **Parents → Register Now**, use an inbox you control, select **Send code by email**, then enter the code. Successful verification opens **Activate JK-Campus Wallet**.

The default allowed origins are `https://jkcampus.suresh.app` and `https://jkcampus.vercel.app`. Registration stops at verification until the endpoint is configured and can send mail.

### Manual deployment

From the repository root, run `sam deploy --guided --template-file email-otp/template.yaml` with AWS credentials for the SES region. Enter the sender address for `FromEmail`. Run `API_URL='<VerificationApiUrl>' node email-otp/connect.cjs` using the stack output in place of the placeholder. Commit the updated client and service worker and redeploy the site.

### Demo storage

The account, wallet and sample ID image still live in the browser. Use sample personal details and a sample ID image. The service checks email access only. Production account and wallet operations would also require server-side storage and authorization.
