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

variable "client_origin" {
  type        = string
  description = "Public consumer app URL for CORS"
  default     = "https://app.spotearn.in"
}

variable "otp_provider" {
  type    = string
  default = "msg91"
}

variable "msg91_auth_key_secret_arn" {
  type = string
}

variable "msg91_template_id" {
  type    = string
  default = ""
}

variable "youpi_enabled" {
  type    = bool
  default = true
}

variable "youpi_api_url" {
  type = string
}

variable "youpi_checkout_url" {
  type = string
}

variable "youpi_merchant_id" {
  type = string
}

variable "youpi_merchant_key_secret_arn" {
  type = string
}

variable "youpi_webhook_secret_arn" {
  type = string
}
