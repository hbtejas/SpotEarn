# SpotEarn production infrastructure

Terraform provisions the AWS side of the scale plan:

- VPC across three Mumbai AZs with private/public subnets and NAT gateways
- ECS Fargate services: API, realtime gateway, worker
- ALB with `/socket.io/*` sticky target group
- Multi-AZ ElastiCache Redis with TLS and auth token
- ECR, CloudWatch logs, IAM execution/task roles
- Secrets Manager references for Mongo/JWT/Redis credentials

## Usage

```bash
terraform init -backend-config=backend.hcl
terraform plan -var="environment=staging" -var="container_image=<ecr>:<tag>" \
  -var="mongo_uri_secret_arn=<arn>" -var="jwt_secret_arn=<arn>" \
  -var="redis_auth_secret_arn=<arn>"
```

Configure the S3 backend and set real ACM/HTTPS listener resources before production.
Atlas should be configured with a private endpoint/VPC peering to the same region.
The worker task currently runs the separated job runner; replace its command with the
BullMQ worker entry when queue workers are deployed.
