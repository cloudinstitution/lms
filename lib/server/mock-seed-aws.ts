/** Scenario-based AWS interview questions with model answers (EC2, S3, VPC), from "AWS Scenario-Based Interview Questions". */
export interface SeedQuestion { section: string; question: string; model_answer: string }

export const AWS_SCENARIO_QUESTIONS: SeedQuestion[] = [
  // ---------------- Amazon EC2 ----------------
  { section: "EC2", question: "Your EC2 instance is running, but you can't SSH into it. How do you troubleshoot?",
    model_answer: `Check in order:
- Security group: is inbound port 22 allowed from your IP?
- Network ACL: inbound 22 and outbound ephemeral ports (1024-65535) allowed?
- Route table: the subnet has a route to an Internet Gateway, and the instance has a public IP or Elastic IP.
- Key pair: correct .pem file with chmod 400 and the correct username (ec2-user, ubuntu, etc.).
- Status checks: if failing, review the system log or instance screenshot.
- Fallback: EC2 Instance Connect or SSM Session Manager (no open port 22 needed).` },
  { section: "EC2", question: "Your application's traffic spikes unpredictably during sales events. How do you design for it?",
    model_answer: `Run instances in an Auto Scaling Group behind an Application Load Balancer. Use target tracking (e.g. CPU at 60%) plus scheduled scaling for known sale events. Spread across multiple AZs and use a launch template with a pre-baked AMI so new instances start faster.` },
  { section: "EC2", question: "You need to cut EC2 costs for a 24/7 workload plus batch jobs that can be interrupted.",
    model_answer: `- Steady 24/7 workload: Reserved Instances or Savings Plans (up to ~70% off).
- Batch jobs: Spot Instances with checkpointing so they survive interruptions.
- For both: right-size first using Compute Optimizer or CloudWatch metrics.` },
  { section: "EC2", question: "An instance was stopped and started, and now the app can't be reached at its old IP. Why?",
    model_answer: `A public IPv4 address is released when an instance stops. Use an Elastic IP, or better, put the instance behind a load balancer or a DNS name.` },
  { section: "EC2", question: "You lost the private key for a Linux instance. How do you get back in?",
    model_answer: `Option 1: SSM Session Manager, if the agent and IAM role are already configured.
Option 2: stop the instance, detach the root EBS volume, attach it to a helper instance, add a new public key to ~/.ssh/authorized_keys, reattach and start. Some instance types also support the EC2 Serial Console.` },
  { section: "EC2", question: "An app on EC2 needs to read from S3. How do you give it credentials?",
    model_answer: `Attach an IAM role through an instance profile. Never store access keys on the instance. The SDK picks up temporary credentials from the instance metadata automatically; enforce IMDSv2.` },
  { section: "EC2", question: "EBS vs Instance Store: when would you choose Instance Store?",
    model_answer: `For temporary, very high-IOPS data such as caches, buffers or scratch space. Data is lost when the instance stops or terminates. Use EBS for anything that must persist.` },
  // ---------------- Amazon S3 ----------------
  { section: "S3", question: "Someone accidentally deleted important files in S3. How do you prevent and recover?",
    model_answer: `- Prevent: enable Versioning (a delete only adds a delete marker), require MFA Delete, use Object Lock for compliance.
- Recover: remove the delete marker or restore a previous version.
- Extra protection: Cross-Region Replication and AWS Backup.` },
  { section: "S3", question: "Logs are accessed often for 30 days, rarely after that, and must be kept for 7 years. How do you control cost?",
    model_answer: `Use a lifecycle policy: S3 Standard, then Standard-IA after 30 days, then Glacier Flexible Retrieval or Deep Archive after 90 days, then expire at 7 years. For unpredictable access patterns, use Intelligent-Tiering.` },
  { section: "S3", question: "How do you serve S3 content worldwide quickly and securely without making the bucket public?",
    model_answer: `Put CloudFront in front of the bucket with Origin Access Control (OAC). The bucket policy allows only that distribution, and Block Public Access stays on.` },
  { section: "S3", question: "Users must upload ~5 GB files directly from the browser without going through your servers. How?",
    model_answer: `Generate pre-signed URLs on the backend and use multipart upload for large files. Add Transfer Acceleration if users are far from the bucket's Region.` },
  { section: "S3", question: "An EC2 instance in a private subnet must reach S3 without going over the internet. How?",
    model_answer: `Create an S3 Gateway VPC Endpoint and add it to the private subnet's route table. It's free and avoids NAT Gateway data charges. Optionally restrict the bucket policy with aws:SourceVpce.` },
  { section: "S3", question: "You get 403 Access Denied on S3 even though the IAM policy allows access. What could be wrong?",
    model_answer: `- An explicit Deny in the bucket policy
- Block Public Access settings
- The object is owned by another account (check ACLs / Object Ownership)
- The KMS key policy doesn't allow the caller to use the key
- An SCP from AWS Organizations
- A VPC endpoint policy restriction` },
  { section: "S3", question: "How do you make sure every object in a bucket is encrypted?",
    model_answer: `New objects get SSE-S3 by default. For key control, set SSE-KMS as the bucket default. Add a bucket policy denying PutObject without the right encryption header, and deny requests where aws:SecureTransport is false.` },
  // ---------------- Amazon VPC ----------------
  { section: "VPC", question: "Design a VPC for a 3-tier web app.",
    model_answer: `One VPC (e.g. 10.0.0.0/16) across 2 or more AZs:
- Public subnets: ALB and NAT Gateway (one per AZ for high availability).
- Private app subnets: EC2/ECS, outbound through the NAT Gateway.
- Private DB subnets: RDS Multi-AZ, no internet route.
Chain security groups: ALB SG -> App SG -> DB SG, each allowing traffic only from the tier before it.` },
  { section: "VPC", question: "Instances in a private subnet can't download OS updates. Why?",
    model_answer: `Likely there is no NAT Gateway, or the private route table is missing 0.0.0.0/0 -> NAT GW. Also check that the NAT Gateway sits in a public subnet with a route to the IGW, and that NACLs allow return traffic.` },
  { section: "VPC", question: "Security Group vs NACL: which would you use to block one malicious IP, and why?",
    model_answer: `A NACL. Security groups support only allow rules; NACLs support explicit deny rules at the subnet level. NACLs are stateless (return traffic needs its own rule); security groups are stateful.` },
  { section: "VPC", question: "Two VPCs need to communicate, and later 15 VPCs across accounts. What do you use?",
    model_answer: `Two VPCs: VPC Peering (non-overlapping CIDRs, not transitive). Many VPCs: Transit Gateway as a hub-and-spoke, to avoid a full mesh of peering connections.` },
  { section: "VPC", question: "You need to connect your on-premises data center to AWS. What are the options?",
    model_answer: `- Site-to-Site VPN: quick and cheap, runs over the internet.
- Direct Connect: a dedicated link with consistent performance; takes weeks to set up.
- Common pattern: Direct Connect as primary with a VPN as backup.` },
  { section: "VPC", question: "How do you troubleshoot why traffic isn't reaching an instance?",
    model_answer: `Enable VPC Flow Logs. REJECT means a security group or NACL is blocking; no entries means check routing. Reachability Analyzer traces the path between source and destination and shows the blocking component.` },
  { section: "VPC", question: "Your VPC is running out of IP addresses. What can you do?",
    model_answer: `Add a secondary CIDR block and create new subnets from it. AWS reserves 5 IPs in every subnet. Plan CIDRs up front so they don't overlap with on-premises networks or other VPCs.` },
]
