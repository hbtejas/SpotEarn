variable "project" {
  type    = string
  default = "spotearn"
}

variable "environment" {
  type        = string
  description = "dev, staging, or prod"
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment must be dev, staging, or prod"
  }
}

variable "aws_region" {
  type    = string
  default = "ap-south-1"
}

variable "container_image" {
  type        = string
  description = "ECR image URI including tag"
}

variable "api_desired_count" {
  type    = number
  default = 2
}

variable "realtime_desired_count" {
  type    = number
  default = 2
}

variable "worker_desired_count" {
  type    = number
  default = 2
}

variable "mongo_uri_secret_arn" {
  type = string
}

variable "jwt_secret_arn" {
  type = string
}

variable "redis_auth_secret_arn" {
  type = string
}
